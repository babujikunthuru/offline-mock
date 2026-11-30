import { useEffect, useMemo, useState } from 'react'
import { useOptionalInterview } from '../../context/InterviewContext'
import { clearUserData, deleteRecording, listRecordings } from '../../utils/indexedDb'

const TOKEN_KEY = 'talkready-token'

function readPreference(key, fallback) {
  const value = localStorage.getItem(key)
  return value === null ? fallback : value
}

async function purgeServerData(token) {
  const response = await fetch('/api/auth/purge-data', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })

  let body
  try {
    body = await response.json()
  } catch {
    throw new Error(response.ok ? 'The server returned an unreadable response.' : `Data purge failed (${response.status}).`)
  }
  if (!response.ok || body?.success === false) {
    throw new Error(body?.error?.message || `Data purge failed (${response.status}).`)
  }
  return body?.data ?? body
}

export default function Settings() {
  const interview = useOptionalInterview()
  const [saveRecordings, setSaveRecordings] = useState(readPreference('talkready-save-recordings', 'false') === 'true')
  const [silenceEndMs, setSilenceEndMs] = useState(Number(readPreference('talkready-silence-end', '1500')))
  const [ttsSpeed, setTtsSpeed] = useState(Number(readPreference('talkready-tts-speed', '1')))
  const [preferredMode, setPreferredMode] = useState(readPreference('talkready-preferred-mode', 'voice'))
  const [ramTier, setRamTier] = useState(readPreference('talkready-ram-tier', 'base'))
  const [recordings, setRecordings] = useState([])
  const [recordingUrls, setRecordingUrls] = useState({})
  const [loadingRecordings, setLoadingRecordings] = useState(true)
  const [busy, setBusy] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const silenceSeconds = useMemo(() => silenceEndMs / 1000, [silenceEndMs])

  const loadRecordings = async () => {
    setLoadingRecordings(true)
    setError('')
    try {
      setRecordings(await listRecordings())
    } catch (loadError) {
      setError(loadError.message)
    } finally {
      setLoadingRecordings(false)
    }
  }

  useEffect(() => {
    loadRecordings()
  }, [])

  useEffect(() => {
    const urls = {}
    recordings.forEach((recording) => {
      urls[recording.id] = URL.createObjectURL(recording.blob)
    })
    setRecordingUrls(urls)
    return () => Object.values(urls).forEach((url) => URL.revokeObjectURL(url))
  }, [recordings])

  const setRecordingPreference = (enabled) => {
    setSaveRecordings(enabled)
    localStorage.setItem('talkready-save-recordings', String(enabled))
    interview?.setRecordingEnabled(enabled)
    setMessage(enabled
      ? 'New voice answers will be saved only in this browser.'
      : 'Recording is off. New answers will not be saved.')
  }

  const setSilencePreference = (value) => {
    const milliseconds = Number(value)
    setSilenceEndMs(milliseconds)
    localStorage.setItem('talkready-silence-end', String(milliseconds))
  }

  const setSpeedPreference = (value) => {
    const speed = Number(value)
    setTtsSpeed(speed)
    localStorage.setItem('talkready-tts-speed', String(speed))
  }

  const setModePreference = (value) => {
    setPreferredMode(value)
    localStorage.setItem('talkready-preferred-mode', value)
    interview?.setPreferredMode(value)
  }

  const saveSettings = async () => {
    const token = localStorage.getItem(TOKEN_KEY) || ''
    setBusy(true)
    setError('')
    setMessage('')
    localStorage.setItem('talkready-ram-tier', ramTier)
    try {
      const response = await fetch('/api/auth/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ramTier }),
      })
      let body
      try {
        body = await response.json()
      } catch {
        throw new Error(response.ok ? 'The server returned an unreadable response.' : `Settings save failed (${response.status}).`)
      }
      if (!response.ok || body?.success === false) {
        throw new Error(body?.error?.message || `Settings save failed (${response.status}).`)
      }
      setMessage('Settings saved. Your account is still signed in.')
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setBusy(false)
    }
  }

  const removeRecording = async (id) => {
    setError('')
    try {
      await deleteRecording(id)
      setRecordings((current) => current.filter((recording) => recording.id !== id))
    } catch (deleteError) {
      setError(deleteError.message)
    }
  }

  const deleteAllData = async () => {
    const token = localStorage.getItem(TOKEN_KEY) || ''
    setBusy(true)
    setError('')
    setMessage('')
    let localError = null

    try {
      await clearUserData()
      setRecordings([])
    } catch (clearError) {
      localError = clearError
    }

    try {
      Object.keys(localStorage).forEach((key) => {
        if (key !== TOKEN_KEY) localStorage.removeItem(key)
      })
      setSaveRecordings(false)
      setSilenceEndMs(1500)
      setTtsSpeed(1)
      setPreferredMode('voice')
      setRamTier('base')
      interview?.resetPreferences()
    } catch (storageError) {
      localError = localError
        ? new Error(`${localError.message}; ${storageError.message}`)
        : storageError
    }

    try {
      await purgeServerData(token)
      setMessage(localError
        ? `Server data deleted, but local browser data could not be fully cleared: ${localError.message}`
        : 'All personal data was deleted from this browser and the server. Your account remains signed in.')
      setShowDeleteDialog(false)
    } catch (purgeError) {
      setError(localError
        ? `Could not clear local data (${localError.message}) or server data (${purgeError.message}).`
        : `Local data was cleared, but the server purge failed: ${purgeError.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-4xl space-y-5 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">TalkReady</p>
        <h1 className="text-2xl font-bold sm:text-3xl">Privacy & settings</h1>
      </header>

      <section className="rounded-2xl border border-teal-200 bg-teal-50 p-4 sm:p-5">
        <h2 className="text-lg font-bold text-teal-950">Your audio stays on your device</h2>
        <p className="mt-2 text-sm leading-6 text-teal-950">
          Recording is off by default. When you turn it on, answer audio is saved only in this browser’s IndexedDB for playback here. Audio recordings are never uploaded to the server. Interview speech may still be streamed for live transcription while you practice.
        </p>
        <label className="mt-4 flex min-h-11 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            checked={saveRecordings}
            onChange={(event) => setRecordingPreference(event.target.checked)}
            className="h-5 w-5 accent-teal-800"
          />
          Save Recordings
          <span className="text-xs font-normal text-slate-600">{saveRecordings ? 'On' : 'Off'}</span>
        </label>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">Saved recordings</h2>
            <p className="text-sm text-slate-600">These recordings exist only in this browser.</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{recordings.length} saved</span>
        </div>
        {loadingRecordings ? <p role="status" className="text-sm text-slate-500">Loading recordings…</p>
          : recordings.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No recordings saved.</p>
            : <ul className="space-y-3">
              {recordings.map((recording) => (
                <li key={recording.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3">
                  <div className="min-w-32 flex-1 text-sm">
                    <p className="font-semibold">Question {recording.questionId}</p>
                    <p className="text-xs text-slate-500">Session {recording.sessionId}</p>
                  </div>
                  {recordingUrls[recording.id] && <audio controls preload="none" src={recordingUrls[recording.id]} className="h-10 max-w-full" />}
                  <button type="button" onClick={() => removeRecording(recording.id)} className="min-h-9 rounded-lg border border-red-200 px-3 text-sm font-semibold text-red-800 hover:bg-red-50">Delete</button>
                </li>
              ))}
            </ul>}
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="text-lg font-bold">Interview preferences</h2>
        <label className="block text-sm font-semibold">
          Silence before an answer ends: {silenceSeconds.toFixed(1)} seconds
          <input type="range" min="1500" max="2000" step="100" value={silenceEndMs} onChange={(event) => setSilencePreference(event.target.value)} className="mt-2 block w-full accent-teal-800" />
          <span className="mt-1 flex justify-between text-xs font-normal text-slate-500"><span>1.5 s</span><span>2.0 s</span></span>
        </label>
        <label className="block text-sm font-semibold">
          Interviewer voice speed: {ttsSpeed.toFixed(1)}×
          <input type="range" min="0.7" max="1.3" step="0.1" value={ttsSpeed} onChange={(event) => setSpeedPreference(event.target.value)} className="mt-2 block w-full accent-teal-800" />
          <span className="mt-1 flex justify-between text-xs font-normal text-slate-500"><span>0.7×</span><span>1.3×</span></span>
        </label>
        <label className="block text-sm font-semibold">
          Preferred interview mode
          <select value={preferredMode} onChange={(event) => setModePreference(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal sm:max-w-xs">
            <option value="voice">Voice</option>
            <option value="text">Text</option>
          </select>
        </label>
        <fieldset>
          <legend className="text-sm font-semibold">Hardware / RAM tier</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {[
              ['base', 'Base · 3 GB'],
              ['standard', 'Standard · 4–6 GB'],
              ['high', 'High · 8 GB+'],
            ].map(([value, label]) => (
              <label key={value} className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm ${ramTier === value ? 'border-teal-700 bg-teal-50' : 'border-slate-300'}`}>
                <input type="radio" name="ram-tier" value={value} checked={ramTier === value} onChange={() => setRamTier(value)} className="accent-teal-800" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="button" onClick={saveSettings} disabled={busy} className="min-h-10 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? 'Saving…' : 'Save settings'}
        </button>
      </section>

      {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}

      <section className="rounded-2xl border border-red-200 bg-white p-4 sm:p-5">
        <h2 className="text-lg font-bold text-red-900">Delete All Data</h2>
        <p className="mt-1 text-sm text-slate-600">Deletes your server-side practice data, local recordings, and cached dashboard/report copies. Your account stays signed in.</p>
        <button type="button" onClick={() => setShowDeleteDialog(true)} className="mt-3 min-h-10 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800">Delete All Data</button>
      </section>

      {showDeleteDialog && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4" role="presentation">
          <section role="alertdialog" aria-modal="true" aria-labelledby="delete-data-heading" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h2 id="delete-data-heading" className="text-xl font-bold text-red-900">Permanently delete your data?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">This removes server practice records and local recordings and cached copies. This cannot be undone.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setShowDeleteDialog(false)} className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold">Cancel</button>
              <button type="button" disabled={busy} onClick={deleteAllData} className="min-h-10 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Deleting…' : 'Confirm delete'}</button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}
