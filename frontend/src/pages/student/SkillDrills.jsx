import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { connectSocket, disconnectSocket } from '../../api/socketClient'
import { startCapture } from '../../utils/audio'
import { countFillers } from '../../utils/fillers'

const DRILLS = [
  {
    id: 'thirty_second',
    title: '30-Second Answer',
    description: 'Give a clear, structured response before time runs out.',
    duration: 30,
    promptList: [
      'Tell me about a skill you recently learned.',
      'Describe a challenge you solved at school or work.',
      'What makes a teammate dependable?',
      'Explain a project you are proud of.',
      'How do you organize your time under pressure?',
      'Describe a time you received useful feedback.',
      'What motivates you to keep improving?',
      'Tell me about a decision you made with limited information.',
    ],
  },
  {
    id: 'no_filler',
    title: 'No-Filler Challenge',
    description: 'Speak naturally for 20 seconds without filler words.',
    duration: 20,
    promptList: [
      'Explain how you prepare for an important meeting.',
      'Describe your ideal way to learn a new topic.',
      'Talk about a useful tool you use every day.',
      'Explain how you handle an unexpected change.',
      'Describe what makes communication effective.',
      'Talk about a goal you are working toward.',
      'Explain how you would help a new teammate.',
      'Describe a small improvement that made a big difference.',
    ],
  },
  {
    id: 'pace_control',
    title: 'Pace Control',
    description: 'Practice a steady speaking pace in the 110–150 WPM target band.',
    duration: 30,
    promptList: [
      'Explain why planning helps a team deliver reliable work.',
      'Describe how you would approach a difficult problem.',
      'Talk about a technology that has improved your daily life.',
      'Explain the value of asking thoughtful questions.',
      'Describe how you decide which task to do first.',
      'Talk about a time collaboration improved an outcome.',
      'Explain how you check that your work is accurate.',
      'Describe what you do when you do not know an answer.',
    ],
  },
  {
    id: 'explain_simply',
    title: 'Explain It Simply',
    description: 'Explain a technical idea in plain language.',
    duration: 45,
    promptList: [
      'Explain an API as if you were talking to a new teammate.',
      'Explain what a database index does without using jargon.',
      'Explain cloud storage to someone who has never used it.',
      'Explain how a password manager keeps accounts organized.',
      'Explain what a software bug is and how it gets fixed.',
      'Explain encryption using an everyday comparison.',
      'Explain what a cache does and why it can help.',
      'Explain version control to someone new to software.',
    ],
  },
]

function getWordCount(text) {
  const words = text.trim().match(/\S+/g)
  return words ? words.length : 0
}

async function scoreDrill(payload) {
  const response = await fetch('/api/drills/score', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${localStorage.getItem('talkready-token') || ''}`,
    },
    body: JSON.stringify(payload),
  })

  let body
  try {
    body = await response.json()
  } catch {
    throw new Error(response.ok ? 'The scoring service returned an unreadable response.' : `Scoring failed (${response.status}).`)
  }

  if (!response.ok || body?.success === false) {
    throw new Error(body?.error?.message || `Scoring failed (${response.status}).`)
  }

  return body?.data ?? body
}

export default function SkillDrills() {
  const [selectedId, setSelectedId] = useState(DRILLS[0].id)
  const [promptIndex, setPromptIndex] = useState(0)
  const [mode, setMode] = useState('voice')
  const [status, setStatus] = useState('ready')
  const [remainingSec, setRemainingSec] = useState(DRILLS[0].duration)
  const [finalTranscript, setFinalTranscript] = useState('')
  const [partialTranscript, setPartialTranscript] = useState('')
  const [typedAnswer, setTypedAnswer] = useState('')
  const [scoreResult, setScoreResult] = useState(null)
  const [error, setError] = useState('')
  const [scoringError, setScoringError] = useState('')
  const [micLevel, setMicLevel] = useState(0)
  const [voiceActive, setVoiceActive] = useState(false)

  const activeRef = useRef(false)
  const startedAtRef = useRef(0)
  const scorePayloadRef = useRef(null)
  const captureRef = useRef(null)
  const socketRef = useRef(null)
  const finalTranscriptRef = useRef('')
  const partialTranscriptRef = useRef('')
  const modeRef = useRef(mode)
  const selectedRef = useRef(DRILLS[0])
  const promptIndexRef = useRef(0)

  const selectedDrill = DRILLS.find((drill) => drill.id === selectedId) || DRILLS[0]
  const prompt = selectedDrill.promptList[promptIndex % selectedDrill.promptList.length]
  const currentTranscript = mode === 'text'
    ? typedAnswer
    : [finalTranscript, partialTranscript].filter(Boolean).join(' ')
  const wordCount = getWordCount(currentTranscript)
  const elapsedSec = selectedDrill.duration - remainingSec
  const liveWpm = elapsedSec > 0 ? Math.round((wordCount / elapsedSec) * 60) : 0
  const liveFillerCount = countFillers(currentTranscript)
  const progress = selectedDrill.duration > 0 ? elapsedSec / selectedDrill.duration : 0

  const cleanupVoice = useCallback(() => {
    if (captureRef.current) {
      captureRef.current.stop()
      captureRef.current = null
    }
    if (socketRef.current) {
      socketRef.current.off('interview:transcript')
      socketRef.current.off('interview:error')
      socketRef.current = null
      disconnectSocket()
    }
    setVoiceActive(false)
    setMicLevel(0)
  }, [])

  const postScore = useCallback(async (payload) => {
    setStatus('scoring')
    setScoringError('')
    try {
      const result = await scoreDrill(payload)
      setScoreResult(result)
      setStatus('result')
    } catch (requestError) {
      setScoringError(requestError.message)
      setStatus('score-error')
    }
  }, [])

  const finishDrill = useCallback(() => {
    if (!activeRef.current) return
    activeRef.current = false
    const drill = selectedRef.current
    const durationSec = Math.min(
      drill.duration,
      Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000)),
    )
    const transcript = modeRef.current === 'text'
      ? typedAnswer
      : [finalTranscriptRef.current, partialTranscriptRef.current].filter(Boolean).join(' ')
    const words = getWordCount(transcript)
    const wpm = durationSec > 0 ? Math.round((words / durationSec) * 60) : 0
    const payload = {
      drillType: drill.id,
      transcript,
      durationSec,
      wpm,
      fillerCount: countFillers(transcript),
      words,
    }

    scorePayloadRef.current = payload
    setRemainingSec(0)
    setFinalTranscript(finalTranscriptRef.current)
    setPartialTranscript(partialTranscriptRef.current)
    cleanupVoice()
    postScore(payload)
  }, [cleanupVoice, postScore, typedAnswer])

  useEffect(() => {
    selectedRef.current = selectedDrill
    promptIndexRef.current = promptIndex
    modeRef.current = mode
  }, [mode, promptIndex, selectedDrill])

  useEffect(() => {
    if (status !== 'running') return undefined

    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000)
      const remaining = Math.max(0, selectedRef.current.duration - elapsed)
      setRemainingSec(remaining)
      if (remaining === 0) finishDrill()
    }, 250)

    return () => window.clearInterval(timer)
  }, [finishDrill, status])

  useEffect(() => () => {
    activeRef.current = false
    cleanupVoice()
  }, [cleanupVoice])

  const selectDrill = (drill) => {
    if (status === 'running' || status === 'starting' || status === 'scoring') return
    setSelectedId(drill.id)
    setRemainingSec(drill.duration)
    setScoreResult(null)
    setError('')
    setScoringError('')
  }

  const beginDrill = async () => {
    cleanupVoice()
    setError('')
    setScoringError('')
    setScoreResult(null)
    setFinalTranscript('')
    setPartialTranscript('')
    setTypedAnswer('')
    finalTranscriptRef.current = ''
    partialTranscriptRef.current = ''
    setRemainingSec(selectedDrill.duration)
    activeRef.current = true

    if (mode === 'text') {
      startedAtRef.current = Date.now()
      setStatus('running')
      return
    }

    setStatus('starting')

    try {
      const socket = connectSocket(localStorage.getItem('talkready-token'))
      socketRef.current = socket
      socket.off('interview:transcript')
      socket.off('interview:error')
      socket.on('interview:transcript', (payload) => {
        if (!activeRef.current || modeRef.current !== 'voice' || !payload?.text) return

        if (payload.isFinal) {
          finalTranscriptRef.current = `${finalTranscriptRef.current} ${payload.text}`.trim()
          partialTranscriptRef.current = ''
          setFinalTranscript(finalTranscriptRef.current)
          setPartialTranscript('')
        } else {
          partialTranscriptRef.current = payload.text
          setPartialTranscript(payload.text)
        }
      })
      socket.on('interview:error', (payload) => {
        if (activeRef.current) {
          setError(payload?.message || 'Live transcription is unavailable. Switch to text to keep practicing.')
        }
      })

      const capture = await startCapture({
        onPcm: (buffer) => {
          if (activeRef.current && modeRef.current === 'voice') {
            socket.emit('audio:chunk', buffer)
          }
        },
        onLevel: (level) => {
          if (activeRef.current) setMicLevel(Math.min(100, Math.round(level * 220)))
        },
      })

      if (!activeRef.current) {
        capture.stop()
        return
      }

      captureRef.current = capture
      setVoiceActive(true)
      startedAtRef.current = Date.now()
      setStatus('running')
    } catch (captureError) {
      if (!activeRef.current) return
      cleanupVoice()
      modeRef.current = 'text'
      setMode('text')
      setError(`${captureError.message} You can continue with typed answers.`)
      startedAtRef.current = Date.now()
      setStatus('running')
    }
  }

  const switchToText = () => {
    const currentVoiceText = [finalTranscriptRef.current, partialTranscriptRef.current]
      .filter(Boolean)
      .join(' ')
    if (currentVoiceText) setTypedAnswer(currentVoiceText)
    modeRef.current = 'text'
    setMode('text')
    cleanupVoice()
  }

  const retryDrill = () => {
    setPromptIndex((current) => (current + 1) % selectedDrill.promptList.length)
    setRemainingSec(selectedDrill.duration)
    setFinalTranscript('')
    setPartialTranscript('')
    setTypedAnswer('')
    finalTranscriptRef.current = ''
    partialTranscriptRef.current = ''
    setScoreResult(null)
    setError('')
    setScoringError('')
    setStatus('ready')
  }

  const circleOffset = useMemo(() => {
    const circumference = 2 * Math.PI * 44
    return circumference * (1 - Math.max(0, Math.min(1, progress)))
  }, [progress])

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">TalkReady</p>
        <h1 className="text-2xl font-bold sm:text-3xl">Communication drills</h1>
        <p className="mt-1 text-sm text-slate-600">Practice with your microphone or type whenever speech recognition is unavailable.</p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2">
        {DRILLS.map((drill) => (
          <button
            type="button"
            key={drill.id}
            onClick={() => selectDrill(drill)}
            disabled={status === 'running' || status === 'starting' || status === 'scoring'}
            aria-pressed={selectedDrill.id === drill.id}
            className={`rounded-2xl border p-4 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 disabled:opacity-60 ${
              selectedDrill.id === drill.id
                ? 'border-teal-700 bg-teal-50'
                : 'border-slate-200 bg-white hover:border-slate-400'
            }`}
          >
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{drill.duration} seconds</span>
            <span className="mt-1 block font-bold text-slate-900">{drill.title}</span>
            <span className="mt-1 block text-sm text-slate-600">{drill.description}</span>
          </button>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">{selectedDrill.title}</p>
            <h2 className="mt-2 text-lg font-semibold leading-relaxed sm:text-xl">{prompt}</h2>
          </div>
          <div className="relative grid h-28 w-28 shrink-0 place-items-center" aria-label={`${remainingSec} seconds remaining`}>
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="50" cy="50" r="44" fill="none" stroke="#e2e8f0" strokeWidth="7" />
              <circle
                cx="50"
                cy="50"
                r="44"
                fill="none"
                stroke="#0f766e"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 44}
                strokeDashoffset={circleOffset}
              />
            </svg>
            <span className="font-mono text-2xl font-bold tabular-nums">{remainingSec}s</span>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Answer mode">
            <button type="button" onClick={() => setMode('voice')} disabled={status === 'running' || status === 'starting'} aria-pressed={mode === 'voice'} className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${mode === 'voice' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>Voice</button>
            <button type="button" onClick={() => setMode('text')} disabled={status === 'running' || status === 'starting'} aria-pressed={mode === 'text'} className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${mode === 'text' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>Text</button>
          </div>
          {(status === 'ready' || status === 'result' || status === 'score-error') && (
            <button type="button" onClick={beginDrill} className="min-h-11 rounded-xl bg-teal-800 px-5 font-semibold text-white hover:bg-teal-900">
              {status === 'ready' ? 'Start drill' : 'Try again'}
            </button>
          )}
          {status === 'running' && (
            <button type="button" onClick={finishDrill} className="min-h-11 rounded-xl border border-slate-300 px-5 font-semibold hover:bg-slate-50">
              Finish drill
            </button>
          )}
          {status === 'starting' && <p role="status" className="text-sm font-semibold text-slate-600">Requesting microphone…</p>}
          {status === 'scoring' && <p role="status" className="text-sm font-semibold text-slate-600">Scoring your drill…</p>}
        </div>

        {status === 'running' && mode === 'voice' && (
          <div className="mt-4 rounded-xl bg-teal-50 p-3">
            <div className="mb-2 flex items-center justify-between text-sm font-semibold text-teal-950">
              <span>{voiceActive ? 'Microphone active' : 'Requesting microphone…'}</span>
              <span className="tabular-nums">{micLevel}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-teal-100">
              <div className="h-full rounded-full bg-teal-700 transition-[width]" style={{ width: `${micLevel}%` }} />
            </div>
            <button type="button" onClick={switchToText} className="mt-3 min-h-9 text-sm font-semibold text-teal-900 underline">
              Use typed fallback
            </button>
          </div>
        )}

        {status === 'running' && mode === 'text' && (
          <label className="mt-4 block text-sm font-semibold" htmlFor="drill-answer">
            Your response
            <textarea
              id="drill-answer"
              rows={5}
              value={typedAnswer}
              onChange={(event) => setTypedAnswer(event.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-300 p-3 font-normal focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-100"
              placeholder="Type your response while the timer runs…"
              autoFocus
            />
          </label>
        )}

        {(status === 'running' || status === 'result') && (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Words</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{wordCount}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Live pace</p>
              <p className={`mt-1 text-xl font-bold tabular-nums ${selectedDrill.id === 'pace_control' && liveWpm >= 110 && liveWpm <= 150 ? 'text-emerald-700' : ''}`}>{liveWpm} WPM</p>
              <div className="mt-2 h-2 rounded-full bg-slate-200">
                <div className="relative h-full rounded-full bg-slate-200">
                  <span className="absolute left-[55%] h-full w-[20%] rounded-full bg-emerald-300" />
                  <span className="absolute top-[-3px] h-4 w-1 rounded bg-slate-900" style={{ left: `${Math.min(100, (liveWpm / 200) * 100)}%` }} />
                </div>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Target: 110–150 WPM</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Filler words</p>
              <p className={`mt-1 text-xl font-bold tabular-nums ${selectedDrill.id === 'no_filler' && liveFillerCount === 0 ? 'text-emerald-700' : ''}`}>{liveFillerCount}</p>
            </div>
          </div>
        )}

        {(status === 'running' || status === 'result') && (
          <div className="mt-4 rounded-xl border border-slate-200 p-3">
            <h3 className="mb-1 text-sm font-semibold">Live transcript</h3>
            <p className="min-h-12 whitespace-pre-wrap text-sm leading-6 text-slate-700">
              {currentTranscript || <span className="text-slate-500">{mode === 'voice' ? 'Speech recognition will appear here. Use typed fallback if needed.' : 'Your typed response will appear here.'}</span>}
            </p>
          </div>
        )}

        {error && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-950" role="status">{error}</p>}
        {scoringError && status === 'score-error' && (
          <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-900" role="alert">
            <p>{scoringError}</p>
            <button type="button" onClick={() => scorePayloadRef.current && postScore(scorePayloadRef.current)} className="mt-2 font-semibold underline">Retry scoring</button>
          </div>
        )}

        {status === 'result' && scoreResult && (
          <section className="mt-4 rounded-2xl border border-teal-200 bg-teal-50 p-4 sm:p-5" aria-live="polite">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-teal-900">{scoreResult.passed ? 'Drill passed' : 'Keep practicing'}</p>
                <p className="mt-1 text-4xl font-bold tabular-nums text-teal-950">{scoreResult.score}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${scoreResult.passed ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-950'}`}>
                {scoreResult.passed ? 'PASSED' : 'NOT YET'}
              </span>
            </div>
            {scoreResult.feedback && <p className="mt-3 text-sm leading-6 text-teal-950">{scoreResult.feedback}</p>}
            <button type="button" onClick={retryDrill} className="mt-4 min-h-10 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white hover:bg-teal-900">
              Retry drill
            </button>
          </section>
        )}
      </section>
    </main>
  )
}
