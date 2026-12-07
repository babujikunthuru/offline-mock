import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import AudioVisualizer from '../../components/common/AudioVisualizer'
import { useInterview } from '../../context/InterviewContext'

function hasAudioWorkletSupport() {
  try {
    const contextPrototype = window.AudioContext?.prototype
    return Boolean(
      window.AudioContext &&
      (window.AudioWorkletNode || globalThis.AudioWorkletNode) &&
      contextPrototype &&
      'audioWorklet' in contextPrototype
    )
  } catch {
    return false
  }
}

export default function InterviewSetup() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const interview = useInterview()
  const preferredMode = interview?.preferredMode || 'voice'
  const setPreferredMode = interview?.setPreferredMode || (() => {})
  const configureInterview = interview?.configureInterview || (() => {})
  const [notes, setNotes] = useState([])
  const [notesLoading, setNotesLoading] = useState(true)
  const [notesError, setNotesError] = useState('')
  const [activeSession, setActiveSession] = useState(null)
  const [activeSessionError, setActiveSessionError] = useState('')
  const [retryNotes, setRetryNotes] = useState(0)
  const [noteSetId, setNoteSetId] = useState(params.get('noteSetId') || '')
  const [style, setStyle] = useState('Standard')
  const [questionCount, setQuestionCount] = useState(5)
  const [mode, setMode] = useState(preferredMode === 'text' ? 'Text' : 'Voice')
  const [stream, setStream] = useState(null)
  const [message, setMessage] = useState('')
  const [micReady, setMicReady] = useState(false)
  const [speechPassed, setSpeechPassed] = useState(false)

  useEffect(() => {
    let active = true
    axiosClient.get('/interview/sessions').then((result) => {
      if (!active) return
      const rows = Array.isArray(result) ? result : result?.sessions
      const savedSession = Array.isArray(rows)
        ? rows.find((session) => ['active', 'paused'].includes(session.status))
        : null
      setActiveSession(savedSession || null)
      setActiveSessionError('')
    }).catch((reason) => {
      if (active) {
        setActiveSessionError(reason.message || 'Unable to check for an existing interview.')
      }
    })
    axiosClient.get('/notes').then((result) => {
      const rows = result?.noteSets || result || []
      if (active) setNotes(rows.map((note) => ({ ...note, id: note.id || note._id })))
    }).catch((reason) => {
      if (active) {
        setNotes([])
        setNotesError(reason.message || 'Unable to load your study material.')
      }
    }).finally(() => {
      if (active) setNotesLoading(false)
    })
    return () => { active = false }
  }, [retryNotes])

  const voiceUnsupported = mode === 'Voice' && !hasAudioWorkletSupport()

  async function startMicCheck() {
    setMessage('')
    setMicReady(false)
    setSpeechPassed(false)
    if (!hasAudioWorkletSupport()) {
      setMessage('Voice mode requires AudioWorklet support. Switch to Text mode to continue.')
      return
    }
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      setStream(nextStream)
      setMicReady(true)
      setMessage('Microphone connected. Speak a short sentence to check the input level.')
    } catch {
      setMessage('Microphone access was denied. Set Microphone to Allow in browser settings.')
    }
  }

  function beginSpeechTest() {
    setMessage('Speak a short sentence. This checks microphone input level; it does not analyze your speech.')
  }

  function emitLevel(level) {
    if (micReady && !speechPassed && level > -40) {
      setSpeechPassed(true)
      setMessage('Microphone input check passed. Speech transcription depends on the configured service.')
    }
  }

  function switchText() {
    setMode('Text')
    setPreferredMode('text')
    setMessage('')
    stream?.getTracks().forEach((track) => track.stop())
    setStream(null)
    setMicReady(false)
    setSpeechPassed(false)
  }

  function switchVoice() {
    setMode('Voice')
    setMessage('')
    setMicReady(false)
    setSpeechPassed(false)
  }

  function retryTopics() {
    setNotesLoading(true)
    setNotesError('')
    setRetryNotes((current) => current + 1)
  }

  function start() {
    if (notesLoading || notesError || !notes.some((note) => note.id === noteSetId)) return
    const setupMode = mode === 'Text' ? 'text' : 'voice'
    localStorage.setItem('talkready-interview-setup', JSON.stringify({ noteSetId, style, questionCount, mode: setupMode }))
    configureInterview({ noteSetId, style, questionCount, mode: mode === 'Text' ? 'Text' : 'Voice' })
    setPreferredMode(setupMode)
    stream?.getTracks().forEach((track) => track.stop())
    navigate('/student/interview')
  }

  const micPassed = mode === 'Text' || (micReady && speechPassed)
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-700">Interview workspace</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Set up an interview</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Choose what to practice and how you want to respond. Your completed session and rubric feedback are saved to your account.</p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(17rem,0.85fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <p className="text-xs font-bold uppercase tracking-wider text-primary-700">Session plan</p>
          <h2 className="mt-1 text-lg font-bold">Choose your material</h2>
          <label htmlFor="note-set" className="mb-2 mt-5 block text-sm font-semibold">Topic / note set</label>
          <select
            id="note-set"
            value={noteSetId}
            onChange={(event) => setNoteSetId(event.target.value)}
            disabled={notesLoading || Boolean(notesError)}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100 disabled:opacity-60"
          >
            <option value="">Select a topic or note set</option>
            {notes.map((note) => <option key={note.id} value={note.id}>{note.title}</option>)}
          </select>
          {notesLoading && <p role="status" className="mt-2 text-sm text-slate-600">Loading available topics...</p>}
          {notesError && (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p role="alert">{notesError}</p>
              <button
                type="button"
                onClick={retryTopics}
                className="mt-3 rounded-lg border border-red-200 px-3 py-2 font-semibold hover:bg-white"
              >
                Retry loading topics
              </button>
            </div>
          )}
          {activeSession && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div>
                <p className="font-semibold text-amber-950">You have an interview to resume</p>
                <p className="mt-1 text-sm text-amber-900">
                  {activeSession.noteSetTitle || 'Saved interview'} · {activeSession.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/student/interview?sessionId=${encodeURIComponent(activeSession.id)}`)}
                className="min-h-10 rounded-lg bg-amber-800 px-4 py-2 text-sm font-bold text-white"
              >
                Resume active interview
              </button>
            </section>
          )}
          {activeSessionError && (
            <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              {activeSessionError} Starting an interview will still check the server for conflicts.
            </p>
          )}
          {!notesLoading && !notesError && notes.length === 0 && (
            <p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">No topics are available yet. Add study material in My Notes before starting a session.</p>
          )}
          <label htmlFor="style" className="mb-2 mt-5 block text-sm font-semibold">Interview style</label>
          <select
            id="style"
            value={style}
            onChange={(event) => setStyle(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
          >
            <option value="Friendly">Friendly Coach</option><option value="Standard">Standard</option><option value="Strict">Strict</option><option value="Rapidfire">Rapid-fire</option>
          </select>
          <label htmlFor="count" className="mb-2 mt-5 block text-sm font-semibold">Question count</label>
          <select
            id="count"
            value={questionCount}
            onChange={(event) => setQuestionCount(Number(event.target.value))}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
          >
            <option value={5}>5 questions</option><option value={10}>10 questions</option><option value={15}>15 questions</option>
          </select>
          <p className="mt-3 text-sm text-slate-600">Sessions are limited to 15 minutes.</p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <p className="text-xs font-bold uppercase tracking-wider text-teal-700">Response mode</p>
          <h2 className="mt-1 text-lg font-bold">Choose how to practice</h2>
          <div className="mt-5 grid grid-cols-2 gap-3" role="group" aria-label="Response mode">
            {['Voice', 'Text'].map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => {
                  if (option === 'Text') switchText()
                  else switchVoice()
                }}
                className={`min-h-12 rounded-xl border px-4 py-3 text-sm font-bold transition ${
                  mode === option
                    ? 'border-primary-500 bg-primary-50 text-primary-700 ring-2 ring-primary-100'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {option} mode
              </button>
            ))}
          </div>
          {mode === 'Voice' ? (
            <div className="mt-5 rounded-xl bg-slate-50 p-4">
              <p className="text-sm leading-6 text-slate-600">The check confirms microphone input level only. Speech transcription depends on the configured speech service.</p>
              <button
                type="button"
                onClick={startMicCheck}
                className="mt-4 min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-primary-500"
              >
                Start microphone check
              </button>
              {micReady && !speechPassed && (
                <button
                  type="button"
                  onClick={beginSpeechTest}
                  className="ml-2 mt-4 min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-primary-500"
                >
                  Begin speech test
                </button>
              )}
              {stream && <AudioVisualizer stream={stream} active onLevel={emitLevel} className="mt-4 rounded-lg bg-white" />}
              {(message || voiceUnsupported) && (
                <p
                  role={(message || voiceUnsupported).toString().includes('denied') ? 'alert' : 'status'}
                  className="mt-3 rounded-lg bg-white p-3 text-sm text-slate-700"
                >
                  {message || 'Voice mode requires AudioWorklet support. Switch to Text mode to continue.'}
                </p>
              )}
              <button type="button" onClick={switchText} className="mt-3 block text-sm font-semibold text-primary-700 underline">Switch to Text mode</button>
            </div>
          ) : (
            <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">Type your answers during the session. No microphone permission is required.</p>
          )}
          <button
            type="button"
            disabled={!micPassed || notesLoading || Boolean(notesError) || !notes.some((note) => note.id === noteSetId)}
            onClick={start}
            className="mt-5 min-h-12 w-full rounded-xl bg-gradient-to-r from-primary-700 to-primary-600 px-5 py-3 font-bold text-white shadow-lg shadow-primary-700/20 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Start interview
          </button>
        </section>
      </div>
    </main>
  )
}
