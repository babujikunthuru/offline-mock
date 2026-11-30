import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import AudioVisualizer from '../../components/common/AudioVisualizer'
import axiosClient from '../../api/axiosClient'
import { useInterview } from '../../context/InterviewContext'
import { extractNoteSets, getNoteId, getNoteTitle } from '../../utils/notes'

const SETUP_STORAGE_KEY = 'talkready-interview-setup'
const STYLE_OPTIONS = [
  { value: 'Friendly', label: 'Friendly Coach' },
  { value: 'Standard', label: 'Standard' },
  { value: 'Strict', label: 'Strict' },
  { value: 'Rapidfire', label: 'Rapid-fire' },
]
const QUESTION_COUNTS = [5, 10, 15]
const TEST_SENTENCE = 'TalkReady, I am ready to practice.'

function readSavedSetup() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETUP_STORAGE_KEY) || '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}

function initialQuestionCount(savedCount) {
  const count = Number(savedCount)
  return QUESTION_COUNTS.includes(count) ? count : 5
}

function permissionMessage(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') {
    return 'Microphone access was denied. Allow microphone access for this site, then try the check again.'
  }
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') {
    return 'No microphone was found. Connect a microphone or switch to Text mode.'
  }
  return error?.message || 'The microphone check could not start. Check your browser settings or switch to Text mode.'
}

function getVoiceCompatibilityMessage() {
  if (!navigator.mediaDevices?.getUserMedia) {
    return 'Voice mode requires browser microphone access. Use a supported secure browser or switch to Text mode.'
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  if (!AudioContextClass) {
    return 'Voice mode requires Web Audio support in this browser. Switch to Text mode to continue.'
  }
  if (!('audioWorklet' in AudioContextClass.prototype) || typeof AudioWorkletNode === 'undefined') {
    return 'Voice mode requires AudioWorklet support in this browser. Switch to Text mode to continue.'
  }
  return ''
}

function ambientAdvice(decibels) {
  if (decibels < -40) {
    return { label: 'Quiet', advice: 'Great. Your surroundings are quiet enough for a clear interview.' }
  }
  if (decibels < -25) {
    return { label: 'Moderate', advice: 'Some background sound is present. Move closer to the microphone if you can.' }
  }
  return { label: 'Noisy', advice: 'There is noticeable background noise. Try a quieter space or use a headset.' }
}

export default function InterviewSetup() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const queryNoteSetId = searchParams.get('noteSetId') || ''
  const {
    preferredMode,
    setPreferredMode,
    configureInterview,
  } = useInterview()
  const savedSetupRef = useRef(readSavedSetup())
  const [notes, setNotes] = useState([])
  const [notesLoading, setNotesLoading] = useState(true)
  const [notesError, setNotesError] = useState('')
  const [notesRequestVersion, setNotesRequestVersion] = useState(0)
  const [noteSetId, setNoteSetId] = useState(queryNoteSetId || savedSetupRef.current.noteSetId || '')
  const [style, setStyle] = useState(
    STYLE_OPTIONS.some((option) => option.value === savedSetupRef.current.style)
      ? savedSetupRef.current.style
      : 'Standard',
  )
  const [questionCount, setQuestionCount] = useState(initialQuestionCount(savedSetupRef.current.questionCount))
  const [mode, setMode] = useState(preferredMode === 'text' ? 'Text' : 'Voice')
  const [preferenceError, setPreferenceError] = useState('')
  const [micStage, setMicStageState] = useState('idle')
  const [micError, setMicError] = useState('')
  const [micStream, setMicStream] = useState(null)
  const [ambientDb, setAmbientDb] = useState(null)
  const [starting, setStarting] = useState(false)

  const micStageRef = useRef('idle')
  const streamRef = useRef(null)
  const attemptRef = useRef(0)
  const ambientReadingsRef = useRef([])
  const ambientDbRef = useRef(-60)
  const speechSamplesRef = useRef(0)
  const ambientTimerRef = useRef(null)
  const speechTimerRef = useRef(null)

  const setMicStage = (nextStage) => {
    micStageRef.current = nextStage
    setMicStageState(nextStage)
  }

  const stopMicStream = useCallback(() => {
    attemptRef.current += 1
    if (ambientTimerRef.current) window.clearTimeout(ambientTimerRef.current)
    if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current)
    ambientTimerRef.current = null
    speechTimerRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setMicStream(null)
    setMicStage('idle')
  }, [])

  useEffect(() => {
    let active = true
    setNotesLoading(true)
    setNotesError('')
    axiosClient.get('/notes')
      .then((payload) => {
        if (active) setNotes(extractNoteSets(payload))
      })
      .catch((error) => {
        if (active) setNotesError(error.message || 'Could not load note sets. Check your connection and try again.')
      })
      .finally(() => {
        if (active) setNotesLoading(false)
      })
    return () => {
      active = false
    }
  }, [notesRequestVersion])

  useEffect(() => {
    if (queryNoteSetId) setNoteSetId(queryNoteSetId)
  }, [queryNoteSetId])

  useEffect(() => () => {
    attemptRef.current += 1
    if (ambientTimerRef.current) window.clearTimeout(ambientTimerRef.current)
    if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current)
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify({
        noteSetId,
        style,
        questionCount,
        mode: mode.toLowerCase(),
      }))
      setPreferenceError('')
    } catch (error) {
      setPreferenceError(`Could not save your interview preferences: ${error.message}`)
    }
  }, [noteSetId, style, questionCount, mode])

  useEffect(() => {
    if (micStage !== 'speech-test') return undefined
    speechTimerRef.current = window.setTimeout(() => {
      if (micStageRef.current === 'speech-test') {
        setMicError('We did not detect a clear voice yet. Try speaking a little closer to the microphone.')
        setMicStage('speech-test-ready')
      }
    }, 10000)
    return () => {
      if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current)
      speechTimerRef.current = null
    }
  }, [micStage])

  const handleMicrophoneLevel = useCallback((decibels) => {
    if (micStageRef.current === 'measuring-noise') {
      ambientReadingsRef.current.push(decibels)
      return
    }
    if (micStageRef.current !== 'speech-test') return

    const speechThreshold = ambientDbRef.current + 8
    speechSamplesRef.current = decibels >= speechThreshold
      ? speechSamplesRef.current + 1
      : Math.max(0, speechSamplesRef.current - 1)

    if (speechSamplesRef.current >= 5) {
      setMicError('')
      setMicStage('passed')
    }
  }, [])

  const startMicrophoneCheck = async () => {
    stopMicStream()
    setMicError('')
    setAmbientDb(null)
    ambientReadingsRef.current = []
    speechSamplesRef.current = 0

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone access is not available in this browser. You can continue in Text mode.')
      setMicStage('error')
      return
    }
    if (!(window.AudioContext || window.webkitAudioContext)) {
      setMicError('This browser cannot measure microphone input. You can continue in Text mode.')
      setMicStage('error')
      return
    }

    const attempt = ++attemptRef.current
    setMicStage('requesting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      if (attempt !== attemptRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      streamRef.current = stream
      setMicStream(stream)
      setMicStage('measuring-noise')
      ambientTimerRef.current = window.setTimeout(() => {
        const readings = ambientReadingsRef.current
        if (micStageRef.current !== 'measuring-noise') return
        if (readings.length === 0) {
          setMicError('We could not measure microphone input. Check your microphone and try again.')
          setMicStage('error')
          return
        }
        const sortedReadings = [...readings].sort((a, b) => a - b)
        const medianDb = sortedReadings[Math.floor(sortedReadings.length / 2)]
        ambientDbRef.current = medianDb
        setAmbientDb(Math.round(medianDb))
        setMicStage('speech-test-ready')
      }, 3000)
    } catch (error) {
      if (attempt !== attemptRef.current) return
      setMicError(permissionMessage(error))
      setMicStage('error')
    }
  }

  const beginSpeechTest = () => {
    speechSamplesRef.current = 0
    setMicError('')
    setMicStage('speech-test')
  }

  const selectMode = (nextMode) => {
    setMode(nextMode)
    setPreferredMode(nextMode.toLowerCase())
    if (nextMode === 'Text') {
      stopMicStream()
      setMicError('')
      setAmbientDb(null)
    } else {
      setMicStage('idle')
    }
  }

  const startInterview = () => {
    if (
      !notes.some((note) => getNoteId(note) === noteSetId)
      || (mode === 'Voice' && micStageRef.current !== 'passed')
    ) return
    const setup = {
      noteSetId,
      style,
      questionCount: Number(questionCount),
      mode,
    }
    try {
      localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify({
        ...setup,
        mode: mode.toLowerCase(),
      }))
      setPreferenceError('')
      stopMicStream()
      configureInterview(setup)
      setStarting(true)
      navigate('/student/interview')
    } catch (error) {
      setStarting(false)
      setPreferenceError(`Could not start the interview: ${error.message}`)
    }
  }

  const canStart = Boolean(
    !notesLoading
    && notes.some((note) => getNoteId(note) === noteSetId)
    && !starting
    && (mode === 'Text' || micStage === 'passed'),
  )
  const noise = ambientDb === null ? null : ambientAdvice(ambientDb)
  const voiceCompatibilityMessage = mode === 'Voice' ? getVoiceCompatibilityMessage() : ''

  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl space-y-5 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">Get ready</p>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Interview setup</h1>
        <p className="mt-2 text-sm text-slate-700">Choose your study notes and interview style, then check your microphone if you plan to use Voice mode.</p>
      </header>

      {notesError && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-900" role="alert">{notesError}</p>}
      {preferenceError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="alert">{preferenceError}</p>}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-label="Interview preferences">
        <div>
          <label htmlFor="note-set" className="mb-1 block text-sm font-semibold">Topic / note set</label>
          <select id="note-set" value={noteSetId} onChange={(event) => setNoteSetId(event.target.value)} disabled={notesLoading || Boolean(notesError)} className="min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 py-2">
            <option value="">{notesLoading ? 'Loading note sets…' : 'Choose a note set'}</option>
            {notes.map((note) => {
              const id = getNoteId(note)
              if (!id) return null
              return <option key={id} value={id}>{getNoteTitle(note)}{note.source === 'prebuilt' ? ' · Prebuilt' : ''}</option>
            })}
          </select>
          {!notesLoading && !notesError && notes.length === 0 && <p className="mt-2 text-sm text-slate-700">No note sets are available yet. <Link className="font-semibold text-teal-900 underline" to="/student/notes">Add your notes</Link>.</p>}
          {!notesLoading && notesError && <button type="button" onClick={() => setNotesRequestVersion((version) => version + 1)} className="mt-2 text-sm font-semibold text-teal-900 underline">Retry loading note sets</button>}
        </div>

        <div>
          <label htmlFor="interview-style" className="mb-1 block text-sm font-semibold">Interview style</label>
          <select id="interview-style" value={style} onChange={(event) => setStyle(event.target.value)} className="min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 py-2">
            {STYLE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>

        <div>
          <label htmlFor="question-count" className="mb-1 block text-sm font-semibold">Number of questions</label>
          <select id="question-count" value={questionCount} onChange={(event) => setQuestionCount(Number(event.target.value))} className="min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 py-2">
            {QUESTION_COUNTS.map((count) => <option key={count} value={count}>{count} questions</option>)}
          </select>
          <p className="mt-1 text-sm text-slate-700">Max 15-minute session</p>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Interview mode</legend>
          <div className="flex flex-wrap gap-3">
            {['Voice', 'Text'].map((option) => (
              <label key={option} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 ${mode === option ? 'border-teal-800 bg-teal-50' : 'border-slate-300'}`}>
                <input type="radio" name="interview-mode" value={option} checked={mode === option} onChange={() => selectMode(option)} />
                <span className="font-medium">{option}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      {mode === 'Voice' && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-labelledby="mic-check-heading">
          <div>
            <h2 id="mic-check-heading" className="text-lg font-bold">Microphone &amp; room check</h2>
            <p className="mt-1 text-sm text-slate-700">We measure background sound for 3 seconds, then ask you to say a short sentence. Audio is not uploaded during this check.</p>
          </div>

          {micStream && <AudioVisualizer stream={micStream} active onLevel={handleMicrophoneLevel} />}

          {voiceCompatibilityMessage && (
            <div className="space-y-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="alert">
              <p>{voiceCompatibilityMessage}</p>
              <button type="button" onClick={() => selectMode('Text')} className="min-h-10 rounded-lg bg-teal-900 px-3 py-2 font-semibold text-white">Switch to Text mode</button>
            </div>
          )}
          {!voiceCompatibilityMessage && micStage === 'idle' && <button type="button" onClick={startMicrophoneCheck} className="min-h-11 rounded-lg border border-teal-900 px-4 py-2 font-semibold text-teal-950 hover:bg-teal-50">Start microphone check</button>}
          {micStage === 'requesting' && <p role="status" className="text-sm text-slate-700">Waiting for microphone permission…</p>}
          {micStage === 'measuring-noise' && <p role="status" aria-live="polite" className="rounded-lg bg-teal-50 p-3 text-sm text-teal-950">Measuring ambient sound for 3 seconds. Please stay quiet.</p>}

          {noise && (
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="font-semibold">Ambient noise: {noise.label} ({ambientDb} dBFS)</p>
              <p className="mt-1 text-sm text-slate-700">{noise.advice}</p>
            </div>
          )}

          {micStage === 'speech-test-ready' && (
            <div className="space-y-3">
              <p className="text-sm text-slate-800">Say this sentence clearly so we can confirm your microphone hears your voice:</p>
              <p className="rounded-lg bg-slate-100 p-3 font-medium">“{TEST_SENTENCE}”</p>
              <button type="button" onClick={beginSpeechTest} className="min-h-11 rounded-lg border border-teal-900 px-4 py-2 font-semibold text-teal-950 hover:bg-teal-50">Begin speech test</button>
            </div>
          )}

          {micStage === 'speech-test' && <p role="status" aria-live="polite" className="rounded-lg bg-teal-50 p-3 text-sm text-teal-950">Speak the sentence now. Listening for your voice…</p>}
          {micStage === 'passed' && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-950">Microphone check passed. You’re ready for a voice interview.</p>}

          {micStage === 'error' && (
            <div className="space-y-3 rounded-lg bg-red-50 p-3 text-sm text-red-950" role="alert">
              <p>{micError}</p>
              <div>
                <p className="font-semibold">To allow microphone access:</p>
                <ol className="mt-1 list-inside list-decimal space-y-1">
                  <li>Open this site’s permissions from the browser address bar.</li>
                  <li>Set Microphone to Allow, then retry the check.</li>
                  <li>If it is still blocked, check your device’s microphone privacy settings.</li>
                </ol>
              </div>
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={startMicrophoneCheck} className="min-h-10 rounded-lg border border-red-900 bg-white px-3 py-2 font-semibold">Try again</button>
                <button type="button" onClick={() => selectMode('Text')} className="min-h-10 rounded-lg bg-teal-900 px-3 py-2 font-semibold text-white">Switch to Text mode</button>
              </div>
            </div>
          )}

          {micStage === 'speech-test-ready' && micError && (
            <p role="alert" className="text-sm text-amber-900">{micError}</p>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/student/dashboard" className="min-h-11 rounded-lg border border-slate-500 px-4 py-2 font-semibold text-slate-900 hover:bg-slate-100">Cancel</Link>
        <button type="button" onClick={startInterview} disabled={!canStart} className="min-h-11 rounded-lg bg-teal-900 px-5 py-2 font-semibold text-white hover:bg-teal-950 disabled:cursor-not-allowed disabled:opacity-50">
          {starting ? 'Starting…' : 'Start interview'}
        </button>
      </div>
    </main>
  )
}
