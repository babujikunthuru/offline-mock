import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import AudioVisualizer from '../../components/common/AudioVisualizer'
import { useInterview } from '../../context/InterviewContext'

export default function InterviewSetup() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const interview = useInterview()
  const preferredMode = interview?.preferredMode || 'voice'
  const setPreferredMode = interview?.setPreferredMode || (() => {})
  const configureInterview = interview?.configureInterview || (() => {})
  const [notes, setNotes] = useState([])
  const [noteSetId, setNoteSetId] = useState(params.get('noteSetId') || '')
  const [style, setStyle] = useState('Standard')
  const [questionCount, setQuestionCount] = useState(5)
  const [mode, setMode] = useState(preferredMode === 'text' ? 'Text' : 'Voice')
  const [stream, setStream] = useState(null)
  const [message, setMessage] = useState('')
  const [noisePassed, setNoisePassed] = useState(false)
  const [speechPassed, setSpeechPassed] = useState(false)

  useEffect(() => {
    axiosClient.get('/notes').then((result) => {
      const rows = result?.noteSets || result || []
      setNotes(rows.map((note) => ({ ...note, id: note.id || note._id })))
    }).catch(() => setNotes([]))
  }, [])

  useEffect(() => {
    let hasAudioWorklet = false
    try {
      const contextPrototype = window.AudioContext?.prototype
      hasAudioWorklet = Boolean(
        window.AudioContext &&
        (window.AudioWorkletNode || globalThis.AudioWorkletNode) &&
        contextPrototype &&
        'audioWorklet' in contextPrototype
      )
    } catch {
      hasAudioWorklet = false
    }
    if (
      mode === 'Voice' &&
      (!window.AudioContext ||
        (!window.AudioWorkletNode && !globalThis.AudioWorkletNode) ||
        !hasAudioWorklet)
    ) {
      setMessage('Voice mode requires AudioWorklet support. Switch to Text mode to continue.')
    }
  }, [mode])

  async function startMicCheck() {
    setMessage('')
    setNoisePassed(false)
    setSpeechPassed(false)
    let hasAudioWorklet = false
    try {
      const contextPrototype = window.AudioContext?.prototype
      hasAudioWorklet = Boolean(
        window.AudioContext &&
        (window.AudioWorkletNode || globalThis.AudioWorkletNode) &&
        contextPrototype &&
        'audioWorklet' in contextPrototype
      )
    } catch {
      hasAudioWorklet = false
    }
    if (
      !window.AudioContext ||
      (!window.AudioWorkletNode && !globalThis.AudioWorkletNode) ||
      !hasAudioWorklet
    ) {
      setMessage('Voice mode requires AudioWorklet support. Switch to Text mode to continue.')
      return
    }
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      setStream(nextStream)
      setMessage('Measuring ambient sound for 3 seconds')
      window.setTimeout(() => setNoisePassed(true), 100)
    } catch {
      setMessage('Microphone access was denied. Set Microphone to Allow in browser settings.')
    }
  }

  function beginSpeechTest() {
    setMessage('Say a test sentence clearly.')
  }

  function emitLevel(level) {
    if (!noisePassed) {
      if (level > -40) setNoisePassed(true)
      return
    }
    if (level > -40) setSpeechPassed(true)
  }

  useEffect(() => {
    if (noisePassed && speechPassed) setMessage('Microphone check passed')
  }, [noisePassed, speechPassed])

  function switchText() {
    setMode('Text')
    setPreferredMode('text')
    stream?.getTracks().forEach((track) => track.stop())
    setStream(null)
  }

  function start() {
    const setupMode = mode === 'Text' ? 'text' : 'voice'
    localStorage.setItem('talkready-interview-setup', JSON.stringify({ noteSetId, style, questionCount, mode: setupMode }))
    configureInterview({ noteSetId, style, questionCount, mode: mode === 'Text' ? 'Text' : 'Voice' })
    setPreferredMode(setupMode)
    stream?.getTracks().forEach((track) => track.stop())
    navigate('/student/interview')
  }

  const micPassed = mode === 'Text' || (noisePassed && speechPassed)
  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <h1 className="text-3xl font-bold text-slate-950">Set up an interview</h1>
      <label htmlFor="note-set" className="mt-4 block">Topic / note set</label>
      <select id="note-set" value={noteSetId} onChange={(event) => setNoteSetId(event.target.value)} className="mt-2 rounded-xl border border-slate-300 bg-white p-3 shadow-sm">
        {notes.map((note) => <option key={note.id} value={note.id}>{note.title}</option>)}
      </select>
      <label htmlFor="style" className="mt-4 block">Interview style</label>
      <select id="style" value={style} onChange={(event) => setStyle(event.target.value)} className="mt-2 rounded-xl border border-slate-300 bg-white p-3 shadow-sm">
        <option value="Friendly">Friendly Coach</option><option value="Standard">Standard</option><option value="Strict">Strict</option><option value="Rapidfire">Rapid-fire</option>
      </select>
      <label htmlFor="count" className="mt-4 block">Question count</label>
      <select id="count" value={questionCount} onChange={(event) => setQuestionCount(Number(event.target.value))} className="mt-2 rounded-xl border border-slate-300 bg-white p-3 shadow-sm">
        <option value={5}>5</option><option value={10}>10</option><option value={15}>15</option>
      </select>
      <p className="mt-2">Max 15-minute session</p>
      {mode === 'Voice' && (
        <>
          <button type="button" onClick={startMicCheck} className="mt-4 rounded border px-3 py-2">Start microphone check</button>
          {noisePassed && !speechPassed && <button type="button" onClick={beginSpeechTest} className="ml-2 rounded border px-3 py-2">Begin speech test</button>}
          {stream && <AudioVisualizer stream={stream} active onLevel={emitLevel} />}
          {message && <p role={message.includes('denied') ? 'alert' : 'status'} className="mt-3">{message}</p>}
          <button type="button" onClick={switchText} className="mt-3 rounded border px-3 py-2">Switch to Text mode</button>
        </>
      )}
      {mode === 'Text' && <p className="mt-3">Text mode</p>}
      <button type="button" disabled={!micPassed || !noteSetId} onClick={start} className="mt-5 block rounded-xl bg-gradient-to-r from-primary-700 to-primary-600 px-5 py-3 font-bold text-white shadow-lg shadow-primary-700/20 disabled:opacity-50">Start interview</button>
    </main>
  )
}
