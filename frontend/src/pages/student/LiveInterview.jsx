import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { connectSocket } from '../../api/socketClient'
import { AUTH_TOKEN_KEY } from '../../api/axiosClient'
import StateBanner from '../../components/interview/StateBanner'
import LiveTranscript from '../../components/interview/LiveTranscript'
import HintLadder from '../../components/interview/HintLadder'
import CommandHUD from '../../components/interview/CommandHUD'

const ACTIVE_SESSION_KEY = 'talkready-active-interview-session'

function readSetup() {
  try {
    return JSON.parse(localStorage.getItem('talkready-interview-setup')) || {}
  } catch {
    return {}
  }
}

export default function LiveInterview() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const resumeSessionId = searchParams.get('sessionId')
  const setup = useMemo(readSetup, [])
  const socketRef = useRef(null)
  const startRequestedRef = useRef(false)
  const connectedSocketIdRef = useRef(null)
  const [state, setState] = useState('WARMUP')
  const [questionText, setQuestionText] = useState('')
  const [transcript, setTranscript] = useState('')
  const [words, setWords] = useState([])
  const [questionIndex, setQuestionIndex] = useState(0)
  const [totalQuestions, setTotalQuestions] = useState(setup.questionCount || 5)
  const [remainingSec, setRemainingSec] = useState(900)
  const [hintLevel, setHintLevel] = useState(0)
  const [coaching, setCoaching] = useState(null)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState('')
  const [paused, setPaused] = useState(false)
  const [startBlocked, setStartBlocked] = useState(false)
  const [conflictingSessionId, setConflictingSessionId] = useState('')
  useEffect(() => {
    const token = localStorage.getItem(AUTH_TOKEN_KEY)
    if (!token) {
      navigate('/login', { replace: true })
      return undefined
    }
    const socket = connectSocket(token)
    socketRef.current = socket
    const startInterview = (payload) => {
      socket.emit('interview:start', payload, (response) => {
        if (response?.sessionId) {
          localStorage.setItem(ACTIVE_SESSION_KEY, response.sessionId)
        }
      })
    }
    const onState = (event) => {
      setStartBlocked(false)
      setError('')
      setState(event.state)
      setQuestionText(event.text || '')
      setQuestionIndex(event.questionIndex || 0)
      setTotalQuestions(event.totalQuestions || setup.questionCount || 5)
      setRemainingSec(event.remainingSec ?? 900)
      setHintLevel(event.hintLevel || 0)
      setCoaching(event.coaching || null)
      setPaused(event.state === 'PAUSED')
      if (event.sessionId && event.state === 'WRAPUP') {
        localStorage.removeItem(ACTIVE_SESSION_KEY)
      } else if (event.sessionId) {
        localStorage.setItem(ACTIVE_SESSION_KEY, event.sessionId)
      }
      if (event.state === 'WRAPUP') {
        window.setTimeout(() => navigate(`/student/report/${event.sessionId}`), 1200)
      }
    }
    const onTranscript = (event) => {
      setTranscript(event.text || '')
      setWords(event.words || [])
    }
    const onTimer = (event) => setRemainingSec(event.remainingSec || 0)
    const onError = (event) => {
      setStartBlocked(event.code === 'SESSION_ACTIVE')
      setError(event.message || 'The interview could not complete that action. Please try again.')
      setConflictingSessionId(
        event.code === 'SESSION_ACTIVE' && event.sessionId !== resumeSessionId
          ? event.sessionId || ''
          : '',
      )
      if (['SESSION_NOT_FOUND', 'RESUME_EXPIRED'].includes(event.code)) {
        localStorage.removeItem(ACTIVE_SESSION_KEY)
      }
    }
    const onConnect = () => {
      if (connectedSocketIdRef.current && connectedSocketIdRef.current !== socket.id) {
        const sessionId = resumeSessionId || localStorage.getItem(ACTIVE_SESSION_KEY)
        startInterview(sessionId ? { sessionId } : setup)
      }
      connectedSocketIdRef.current = socket.id
    }

    socket.on('interview:state', onState)
    socket.on('interview:transcript', onTranscript)
    socket.on('interview:timer', onTimer)
    socket.on('interview:error', onError)
    socket.on('connect', onConnect)
    if (socket.connected) {
      connectedSocketIdRef.current = socket.id
    }
    if (!startRequestedRef.current) {
      startRequestedRef.current = true
      const sessionId = resumeSessionId || localStorage.getItem(ACTIVE_SESSION_KEY)
      startInterview(sessionId ? { sessionId } : setup)
    }
    return () => {
      socket.off('interview:state', onState)
      socket.off('interview:transcript', onTranscript)
      socket.off('interview:timer', onTimer)
      socket.off('interview:error', onError)
      socket.off('connect', onConnect)
    }
  }, [navigate, resumeSessionId, setup])

  const sendCommand = (command) => {
    socketRef.current?.emit('interview:command', { command })
    if (command === 'pause') setPaused(true)
    if (command === 'resume') setPaused(false)
  }

  const submitText = (event) => {
    event.preventDefault()
    if (!answer.trim()) return
    socketRef.current?.emit('interview:answer_text', { text: answer.trim() })
    setTranscript(answer.trim())
    setAnswer('')
  }

  const completedQuestions = Math.min(totalQuestions, Math.max(1, questionIndex || 1))
  const questionProgress = totalQuestions > 0
    ? Math.round((completedQuestions / totalQuestions) * 100)
    : 0

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-700">Focused practice</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Live interview</h1>
          <p className="mt-2 text-sm text-slate-600">Answer one question at a time. Your session feedback is based on the saved rubric.</p>
        </div>
        <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-sm font-bold text-teal-700">{state}</span>
      </header>
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
          <p>{error}</p>
          {startBlocked && (
            <p className="mt-2">
              Resume that interview before starting another.{' '}
              {conflictingSessionId && (
                <Link
                  className="font-bold underline"
                  to={`/student/interview?sessionId=${encodeURIComponent(conflictingSessionId)}`}
                >
                  Resume active interview
                </Link>
              )}
              {conflictingSessionId && ' · '}
              <Link className="font-bold underline" to="/student/history">View practice history</Link>
            </p>
          )}
        </div>
      )}
      {!startBlocked && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="space-y-5">
          <StateBanner state={state} questionIndex={questionIndex} totalQuestions={totalQuestions} remainingSec={remainingSec} />
          <div
            aria-label={`Question progress ${questionProgress}%`}
            aria-valuemax="100"
            aria-valuemin="0"
            aria-valuenow={questionProgress}
            className="h-1.5 overflow-hidden rounded-full bg-slate-200"
            role="progressbar"
          >
            <div className="h-full rounded-full bg-gradient-to-r from-primary-600 to-teal-500 transition-[width]" style={{ width: `${questionProgress}%` }} />
          </div>
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-xl bg-primary-50 text-sm font-black text-primary-700">Q</span>
              <div>
                <p className="text-sm font-bold text-slate-950">Interviewer</p>
                <p className="text-xs text-slate-600">Take a moment to organize your response</p>
              </div>
            </div>
            <p className="mt-6 text-xl font-semibold leading-8 text-slate-950 sm:text-2xl">
              {questionText || 'Preparing your question…'}
            </p>
            {coaching && (
              <p className="mt-5 rounded-xl border border-primary-300 bg-primary-50 p-4 text-sm leading-6 text-primary-800">
                {coaching.tip || coaching.score || ''}
              </p>
            )}
          </section>
          <LiveTranscript text={transcript} words={words} />
          <Link
            to="/student/assistant"
            state={{ interviewContext: questionText }}
            className="inline-flex min-h-10 items-center rounded-lg border border-primary-300 bg-white px-3 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-50"
          >
            Ask the assistant about this question
          </Link>
          {setup.mode === 'text' && state === 'LISTEN' && (
            <form onSubmit={submitText} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <label htmlFor="answer" className="block text-sm font-semibold text-slate-950">Your answer</label>
              <textarea
                id="answer"
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                className="mt-2 min-h-36 w-full resize-y rounded-xl border border-slate-300 bg-white p-4 text-slate-950 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
                placeholder="Organize your thoughts, then submit your response..."
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600">Your response is submitted for rubric-guided feedback.</p>
                <button
                  type="submit"
                  disabled={!answer.trim()}
                  className="min-h-11 rounded-xl bg-gradient-to-r from-primary-700 to-primary-600 px-5 py-2.5 font-bold text-white shadow-lg shadow-primary-700/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Submit answer
                </button>
              </div>
            </form>
          )}
        </section>
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <HintLadder level={hintLevel} onHint={() => sendCommand('hint')} />
          <CommandHUD onCommand={sendCommand} paused={paused} />
        </aside>
        </div>
      )}
    </main>
  )
}
