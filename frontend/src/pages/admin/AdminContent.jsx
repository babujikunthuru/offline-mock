import { useEffect, useMemo, useState } from 'react'
import { adminRequest, uploadAdminFile } from '../../api/adminClient'
import NotesUploader from '../../components/admin/NotesUploader'
import PhraseBankEditor from '../../components/admin/PhraseBankEditor'
import RoleGuard from '../../components/common/RoleGuard'

const EMPTY_BANKS = { openers: [], reactions: [], transitions: [] }

function extractRubric(payload) {
  return payload?.rubric ?? payload?.config ?? payload ?? {}
}

function validateBanks(banks) {
  return Object.entries(banks).reduce((errors, [key, entries]) => {
    const normalized = entries.map((entry) => entry.trim().toLowerCase()).filter(Boolean)
    if (normalized.length < 10) errors[key] = 'Add at least 10 non-empty entries.'
    else if (new Set(normalized).size !== normalized.length) errors[key] = 'Entries must be unique (ignoring letter case).'
    return errors
  }, {})
}

function ModelPackUploader() {
  const [file, setFile] = useState(null)
  const [sha256, setSha256] = useState('')
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    if (!file || !/^[a-f\d]{64}$/i.test(sha256.trim())) {
      setError('Choose a pack file and enter its 64-character SHA-256 checksum.')
      return
    }

    setBusy(true)
    setError('')
    setMessage('')
    setProgress(0)

    const formData = new FormData()
    formData.append('file', file)
    formData.append('sha256', sha256.trim())
    try {
      const result = await uploadAdminFile('/api/admin/model-pack', formData, setProgress)
      setMessage(result?.message || 'Pack uploaded and checksum verified.')
      setFile(null)
      setSha256('')
    } catch (uploadError) {
      setError(uploadError.code === 'CHECKSUM_MISMATCH'
        ? `CHECKSUM_MISMATCH: ${uploadError.message}`
        : uploadError.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-lg font-bold">Offline model / AI pack</h2>
      <p className="mt-1 text-sm text-slate-600">The server verifies the supplied SHA-256 before installing the pack.</p>
      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Pack file
          <input type="file" onChange={(event) => setFile(event.target.files?.[0] || null)} className="mt-1 block w-full text-sm" />
        </label>
        <label className="block text-sm font-medium">
          Expected SHA-256
          <input value={sha256} onChange={(event) => setSha256(event.target.value)} minLength="64" maxLength="64" spellCheck="false" className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" placeholder="64 hexadecimal characters" />
        </label>
        <div className="sm:col-span-2">
          <button type="submit" disabled={busy || !file} className="min-h-10 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? `Uploading ${progress}%` : 'Upload pack'}
          </button>
          {busy && <div className="mt-2 h-2 rounded-full bg-slate-200"><div className="h-full rounded-full bg-teal-700" style={{ width: `${progress}%` }} /></div>}
        </div>
      </form>
      {message && <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900" role="status">{message}</p>}
      {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900" role="alert">{error}</p>}
    </section>
  )
}

function AdminContentBody() {
  const [phraseBanks, setPhraseBanks] = useState(EMPTY_BANKS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    adminRequest('/api/admin/rubric', { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        const rubric = extractRubric(result)
        const banks = rubric.phraseBanks || {}
        setPhraseBanks({
          openers: Array.isArray(banks.openers) ? banks.openers : [],
          reactions: Array.isArray(banks.reactions) ? banks.reactions : [],
          transitions: Array.isArray(banks.transitions) ? banks.transitions : [],
        })
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) setError(requestError.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  const validationErrors = useMemo(() => validateBanks(phraseBanks), [phraseBanks])
  const saveBanks = async () => {
    if (Object.keys(validationErrors).length > 0) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await adminRequest('/api/admin/rubric', { method: 'PUT', body: { phraseBanks } })
      setMessage('Phrase banks saved.')
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">TalkReady Admin</p>
        <h1 className="text-2xl font-bold sm:text-3xl">Content management</h1>
      </header>
      <NotesUploader />
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Interview phrase banks</h2>
            <p className="text-sm text-slate-600">Phrase lists are used by the interviewer for varied openers, reactions, and transitions.</p>
          </div>
          <button type="button" onClick={saveBanks} disabled={loading || saving || Object.keys(validationErrors).length > 0} className="min-h-10 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white disabled:opacity-50">
            {saving ? 'Saving…' : 'Save phrase banks'}
          </button>
        </div>
        {loading && <p role="status" className="text-sm text-slate-600">Loading phrase banks…</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}
        {Object.keys(validationErrors).length > 0 && (
          <ul className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
            {Object.entries(validationErrors).map(([key, text]) => <li key={key}>{key}: {text}</li>)}
          </ul>
        )}
        {!loading && <PhraseBankEditor phraseBanks={phraseBanks} onChange={(value) => { setPhraseBanks(value); setMessage('') }} />}
      </section>
      <ModelPackUploader />
    </main>
  )
}

export default function AdminContent() {
  return <RoleGuard role="admin"><AdminContentBody /></RoleGuard>
}
