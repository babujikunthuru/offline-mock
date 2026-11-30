import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { connectSocket } from '../../api/socketClient'
import { AUTH_TOKEN_KEY } from '../../api/axiosClient'
import StateBanner from '../../components/interview/StateBanner'
import LiveTranscript from '../../components/interview/LiveTranscript'
import HintLadder from '../../components/interview/HintLadder'
import CommandHUD from '../../components/interview/CommandHUD'

function readSetup() {
  try {
    return JSON.parse(localStorage.getItem('talkready-interview-setup')) || {}
  } catch {
    return {}
  }
}

export default function LiveInterview() {
  const navigate = useNavigate()
  const setup = useMemo(readSetup, [])
  const socketRef = useRef(null)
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
  useEffect(() => {
    const token = localStorage.getItem(AUTH_TOKEN_KEY)
    if (!token) {
      navigate('/login', { replace: true })
      return undefined
    }
    const socket = connectSocket(token)
    socketRef.current = socket
    const onState = (event) => {
      setState(event.state)
      setQuestionText(event.text || '')
      setQuestionIndex(event.questionIndex || 0)
      setTotalQuestions(event.totalQuestions || setup.questionCount || 5)
      setRemainingSec(event.remainingSec ?? 900)
      setHintLevel(event.hintLevel || 0)
      setCoaching(event.coaching || null)
      if (event.state === 'WRAPUP') {
        window.setTimeout(() => navigate(`/student/report/${event.sessionId}`), 1200)
      }
    }
    const onTranscript = (event) => {
      setTranscript(event.text || '')
      setWords(event.words || [])
    }
    const onTimer = (event) => setRemainingSec(event.remainingSec || 0)
    const onError = (event) => setError(`${event.code}: ${event.message}`)

    socket.on('interview:state', onState)
    socket.on('interview:transcript', onTranscript)
    socket.on('interview:timer', onTimer)
    socket.on('interview:error', onError)
    socket.emit('interview:start', setup)
    return () => {
      socket.off('interview:state', onState)
      socket.off('interview:transcript', onTranscript)
      socket.off('interview:timer', onTimer)
      socket.off('interview:error', onError)
    }
  }, [navigate, setup])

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

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-slate-950">Live interview</h1>
        <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-sm font-bold text-teal-700">{state}</span>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_18rem]">
        <section className="space-y-5">
          <StateBanner state={state} questionIndex={questionIndex} totalQuestions={totalQuestions} remainingSec={remainingSec} />
          <div className="rounded-card border border-slate-200 bg-white p-6 shadow-card">
            <p className="text-sm font-semibold text-slate-500">Interviewer</p>
            <p className="mt-3 text-xl font-semibold text-slate-950">{questionText || 'Preparing your question…'}</p>
            {coaching && <p className="mt-4 rounded-lg bg-primary-50 p-3 text-sm">{coaching.tip || coaching.score || ''}</p>}
          </div>
          <LiveTranscript text={transcript} words={words} />
          {setup.mode === 'text' && state === 'LISTEN' && (
            <form onSubmit={submitText} className="rounded-card border border-slate-200 bg-white p-4">
              <label htmlFor="answer" className="block text-sm font-semibold">Your answer</label>
              <textarea id="answer" value={answer} onChange={(event) => setAnswer(event.target.value)} className="mt-2 min-h-28 w-full rounded-xl border border-slate-300 p-3 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100" />
              <button type="submit" className="mt-3 rounded-xl bg-gradient-to-r from-primary-700 to-primary-600 px-5 py-2.5 font-bold text-white shadow-lg shadow-primary-700/20">Submit answer</button>
            </form>
          )}
        </section>
        <aside className="space-y-4">
          <HintLadder level={hintLevel} onHint={() => sendCommand('hint')} />
          <CommandHUD onCommand={sendCommand} paused={paused} />
        </aside>
      </div>
    </main>
  )
}
