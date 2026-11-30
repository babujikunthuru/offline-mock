import { useEffect, useState } from 'react'
import { adminRequest, getAdminToken } from '../../api/adminClient'
import RoleGuard from '../../components/common/RoleGuard'
import RubricEditor from '../../components/admin/RubricEditor'

function unwrapArray(value, keys = []) {
  if (Array.isArray(value)) return value
  for (const key of keys) {
    if (Array.isArray(value?.[key])) return value[key]
  }
  return []
}

function unpackRubric(result) {
  return result?.rubric ?? result?.config ?? result ?? {}
}

function AdminRubricBody() {
  const [contentPercent, setContentPercent] = useState(60)
  const [tier, setTier] = useState('base')
  const [students, setStudents] = useState([])
  const [selectedStudent, setSelectedStudent] = useState('')
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      adminRequest('/api/admin/rubric', { signal: controller.signal }),
      adminRequest('/api/admin/students', { signal: controller.signal }),
    ])
      .then(([rubricResult, studentResult]) => {
        if (controller.signal.aborted) return
        const rubric = unpackRubric(rubricResult)
        setContentPercent(Math.round(Number(rubric.contentWeight ?? 0.6) * 100))
        setTier(rubric.aiPackMode || 'base')
        setStudents(unwrapArray(studentResult, ['students', 'data']))
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) setError(requestError.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  const loadHistory = async (studentId) => {
    setSelectedStudent(studentId)
    setHistoryLoading(true)
    setError('')
    try {
      const result = await adminRequest(`/api/admin/students/${encodeURIComponent(studentId)}/history`)
      setHistory(unwrapArray(result, ['sessions', 'history']))
    } catch (requestError) {
      setError(requestError.message)
      setHistory([])
    } finally {
      setHistoryLoading(false)
    }
  }

  const saveRubric = async () => {
    const contentWeight = contentPercent / 100
    const deliveryWeight = (100 - contentPercent) / 100
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const result = await adminRequest('/api/admin/rubric', {
        method: 'PUT',
        body: { contentWeight, deliveryWeight, aiPackMode: tier },
      })
      const saved = unpackRubric(result)
      setContentPercent(Math.round(Number(saved.contentWeight ?? contentWeight) * 100))
      setTier(saved.aiPackMode || tier)
      setMessage('Rubric settings saved.')
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setSaving(false)
    }
  }

  const exportCsv = async () => {
    setExporting(true)
    setError('')
    try {
      const response = await fetch('/api/admin/export-csv', {
        headers: { Authorization: `Bearer ${getAdminToken()}` },
      })
      if (!response.ok) {
        let body
        try {
          body = await response.json()
        } catch {
          body = null
        }
        throw new Error(body?.error?.message || `CSV export failed (${response.status}).`)
      }

      const blob = await response.blob()
      const disposition = response.headers.get('Content-Disposition') || ''
      const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] || 'talkready-export.csv'
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (exportError) {
      setError(exportError.message)
    } finally {
      setExporting(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">TalkReady Admin</p>
        <h1 className="text-2xl font-bold sm:text-3xl">Rubric & student records</h1>
      </header>
      {loading && <p role="status" className="text-sm text-slate-600">Loading rubric settings…</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}

      <RubricEditor contentWeight={contentPercent} onContentWeightChange={(value) => { setContentPercent(value); setMessage('') }} />

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="text-lg font-bold">Hardware / AI tier</h2>
        <p className="mt-1 text-sm text-slate-600">Choose the model tier that matches the available machine memory.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {[
            { value: 'base', label: 'Base · 3 GB' },
            { value: 'mid', label: 'Standard · 4–6 GB' },
            { value: 'high', label: 'High · 8 GB+' },
          ].map((option) => (
            <button key={option.value} type="button" onClick={() => { setTier(option.value); setMessage('') }} aria-pressed={tier === option.value} className={`min-h-12 rounded-xl border px-3 text-sm font-semibold ${tier === option.value ? 'border-teal-800 bg-teal-50 text-teal-950' : 'border-slate-300 hover:bg-slate-50'}`}>
              {option.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={saveRubric} disabled={loading || saving} className="mt-4 min-h-10 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white disabled:opacity-50">
          {saving ? 'Saving…' : 'Save rubric'}
        </button>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Student histories</h2>
            <p className="text-sm text-slate-600">Choose a student to review their sessions.</p>
          </div>
          <button type="button" onClick={exportCsv} disabled={exporting} className="min-h-10 rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">
            {exporting ? 'Preparing CSV…' : 'Export CSV'}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {students.map((student, index) => {
            const studentId = String(student.id ?? student._id ?? student.studentId ?? '')
            return (
              <button key={studentId || index} type="button" disabled={!studentId} onClick={() => loadHistory(studentId)} className={`min-h-9 rounded-lg border px-3 text-sm ${selectedStudent === studentId ? 'border-teal-700 bg-teal-50' : 'border-slate-300'}`}>
                {student.name || student.studentName || student.email || 'Student'}
              </button>
            )
          })}
          {students.length === 0 && !loading && <p className="text-sm text-slate-500">No students found.</p>}
        </div>
        {historyLoading && <p role="status" className="text-sm text-slate-600">Loading student history…</p>}
        {selectedStudent && !historyLoading && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Notes</th><th className="px-3 py-2">Score</th><th className="px-3 py-2">Status</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {history.length === 0 ? <tr><td colSpan="4" className="px-3 py-5 text-center text-slate-500">No session history.</td></tr> : history.map((session) => (
                  <tr key={session.id || session._id}>
                    <td className="px-3 py-2">{session.startedAt ? new Date(session.startedAt).toLocaleDateString() : '—'}</td>
                    <td className="px-3 py-2">{session.noteSetTitle || session.noteSet || '—'}</td>
                    <td className="px-3 py-2 tabular-nums">{session.totalScore ?? session.finalScore ?? '—'}</td>
                    <td className="px-3 py-2">{session.status || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  )
}

export default function AdminRubric() {
  return <RoleGuard role="admin"><AdminRubricBody /></RoleGuard>
}
