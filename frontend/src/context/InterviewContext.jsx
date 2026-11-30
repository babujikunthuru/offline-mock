import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { connectSocket, disconnectSocket } from '../api/socketClient'
import { startCapture } from '../utils/audio'
import { saveRecording } from '../utils/indexedDb'
import { matchVoiceCommand } from '../utils/voiceCommands'

export const INTERVIEW_STATES = [
  'WARMUP',
  'ASK',
  'LISTEN',
  'THINKING',
  'REACT',
  'FOLLOWUP',
  'HINT',
  'NEXT',
  'WRAPUP',
]

const SPEAKING_STATES = new Set(['WARMUP', 'ASK', 'REACT', 'HINT', 'FOLLOWUP'])
const InterviewContext = createContext(null)

function storedSpeed() {
  const value = Number(localStorage.getItem('talkready-tts-speed'))
  return Number.isFinite(value) && value > 0 ? value : 1
}

export function InterviewProvider({ children }) {
  const [setup, setSetup] = useState(null)
  const [sessionId, setSessionId] = useState(null)
  const [state, setState] = useState(null)
  const [questionText, setQuestionText] = useState('')
  const [hintLevel, setHintLevel] = useState(0)
  const [hints, setHints] = useState([])
  const [transcript, setTranscript] = useState({ partial: '', final: '' })
  const [micStream, setMicStream] = useState(null)
  const [coaching, setCoaching] = useState(null)
  const [questionIndex, setQuestionIndex] = useState(0)
  const [totalQuestions, setTotalQuestions] = useState(0)
  const [remainingSec, setRemainingSec] = useState(0)
  const [micMuted, setMicMuted] = useState(true)
  const [recordingEnabled, setRecordingEnabledState] = useState(
    localStorage.getItem('talkready-save-recordings') === 'true',
  )
  const [preferredMode, setPreferredModeState] = useState(
    localStorage.getItem('talkready-preferred-mode') || 'voice',
  )
  const [connectionStatus, setConnectionStatus] = useState('offline')
  const [error, setError] = useState(null)
  const [isPaused, setIsPaused] = useState(false)
  const [voiceStopRequested, setVoiceStopRequested] = useState(false)

  const socketRef = useRef(null)
  const captureRef = useRef(null)
  const recorderRef = useRef(null)
  const playbackRef = useRef(null)
  const startPromiseRef = useRef(null)
  const wrapupStartedRef = useRef(false)
  const initialSilenceSentRef = useRef(false)
  const mountedRef = useRef(true)
  const stateRef = useRef(null)
  const setupRef = useRef(null)
  const isPausedRef = useRef(false)
  const sessionIdRef = useRef(null)
  const lastVoiceCommandRef = useRef({ key: '', at: 0 })
  const partialVoiceCommandRef = useRef(null)
  const voiceCommandHandlerRef = useRef(null)
  const questionIdRef = useRef(null)
  const questionIndexRef = useRef(0)

  const stopRecording = useCallback(() => {
    const active = recorderRef.current
    recorderRef.current = null
    if (active && active.recorder.state !== 'inactive') active.recorder.stop()
  }, [])

  const startRecording = useCallback((stream) => {
    if (localStorage.getItem('talkready-save-recordings') !== 'true') return
    if (setupRef.current?.mode === 'Text' || recorderRef.current) return
    if (typeof MediaRecorder === 'undefined') {
      setError('Recording is enabled, but MediaRecorder is not supported by this browser.')
      return
    }

    try {
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
        .find((type) => MediaRecorder.isTypeSupported?.(type))
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      const chunks = []
      const sessionIdAtStart = sessionIdRef.current
      const questionIdAtStart = questionIdRef.current || questionIndexRef.current
      recorderRef.current = { recorder, chunks }

      recorder.ondataavailable = (event) => {
        if (event.data?.size > 0) chunks.push(event.data)
      }
      recorder.onerror = () => setError('The browser could not record this answer.')
      recorder.onstop = () => {
        if (recorderRef.current?.recorder === recorder) recorderRef.current = null
        if (localStorage.getItem('talkready-save-recordings') !== 'true' || chunks.length === 0) return

        const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' })
        saveRecording({
          sessionId: sessionIdAtStart,
          questionId: questionIdAtStart,
          blob,
        }).catch((storageError) => {
          if (mountedRef.current) setError(`Could not save this recording locally: ${storageError.message}`)
        })
      }
      recorder.start(250)
    } catch (recordingError) {
      setError(`Could not start local recording: ${recordingError.message}`)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const stopCapture = useCallback(() => {
    stopRecording()
    if (!captureRef.current) return
    captureRef.current.stop()
    captureRef.current = null
    setMicStream(null)
  }, [stopRecording])

  const muteCapture = useCallback(() => {
    if (captureRef.current) captureRef.current.setEnabled(false)
    setMicMuted(true)
  }, [])

  const stopPlayback = useCallback(() => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()

    if (playbackRef.current) {
      if (typeof playbackRef.current.pause === 'function') playbackRef.current.pause()
      playbackRef.current = null
    }
  }, [])

  const beginCapture = useCallback(async () => {
    if (setupRef.current?.mode === 'Text') return
    if (captureRef.current) {
      captureRef.current.setEnabled(true)
      setMicMuted(false)
      startRecording(captureRef.current.stream)
      return
    }

    try {
      const capture = await startCapture({
        silenceEndMs: Number(localStorage.getItem('talkready-silence-end')) || 1500,
        onPcm: (buffer) => {
          if (!isPausedRef.current && stateRef.current === 'LISTEN') {
            socketRef.current?.emit('audio:chunk', buffer)
          }
        },
        onSpeechEnd: () => {
          if (!isPausedRef.current && stateRef.current === 'LISTEN') {
            socketRef.current?.emit('interview:listen_end', { reason: 'silence' })
          }
        },
        onInitialSilence: () => {
          if (initialSilenceSentRef.current) return
          initialSilenceSentRef.current = true
          setError(null)
          if ('speechSynthesis' in window) {
            const utterance = new SpeechSynthesisUtterance('Take your time. Want a hint?')
            utterance.rate = storedSpeed()
            window.speechSynthesis.cancel()
            window.speechSynthesis.speak(utterance)
          }
        },
      })

      captureRef.current = capture
      setMicStream(capture.stream)
      const shouldListen = stateRef.current === 'LISTEN' && !isPausedRef.current
      capture.setEnabled(shouldListen)
      setMicMuted(!shouldListen)
      if (shouldListen) startRecording(capture.stream)
    } catch (captureError) {
      setMicMuted(true)
      setError(captureError.message)
    }
  }, [startRecording])

  const completeTts = useCallback((spokenState) => {
    muteCapture()
    if (!isPausedRef.current) {
      socketRef.current?.emit('interview:tts_done', { state: spokenState })
    }

    if (spokenState === 'WRAPUP' && sessionIdRef.current) {
      stopCapture()
      stopPlayback()
      disconnectSocket()
      localStorage.removeItem('talkready-current-session')
      window.location.assign(`/student/report/${sessionIdRef.current}`)
    }
  }, [muteCapture, stopCapture, stopPlayback])

  const speakFallback = useCallback((text, spokenState) => {
    if (!text || !('speechSynthesis' in window)) {
      completeTts(spokenState)
      return
    }

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.rate = storedSpeed()
    utterance.onend = () => completeTts(spokenState)
    utterance.onerror = () => completeTts(spokenState)
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(utterance)
  }, [completeTts])

  const playAudio = useCallback(async (audioBase64, spokenState, text = '') => {
    if (!audioBase64) {
      speakFallback(text, spokenState)
      return
    }

    try {
      const audio = new Audio(`data:audio/wav;base64,${audioBase64}`)
      audio.playbackRate = storedSpeed()
      playbackRef.current = audio
      audio.onended = () => completeTts(spokenState)
      audio.onerror = () => speakFallback(text, spokenState)
      await audio.play()
    } catch {
      speakFallback(text, spokenState)
    }
  }, [completeTts, speakFallback])

  const handleInterviewState = useCallback((payload) => {
    if (!payload) return

    const nextState = payload.state
    const nextQuestionId = payload.questionId ?? payload.qid ?? payload.question?._id ?? payload.questionIndex
    if (recorderRef.current && (
      nextState === 'WRAPUP'
      || (nextQuestionId !== null && nextQuestionId !== undefined
        && questionIdRef.current !== null
        && String(nextQuestionId) !== String(questionIdRef.current))
    )) {
      stopRecording()
    }
    questionIdRef.current = nextQuestionId ?? questionIdRef.current
    questionIndexRef.current = payload.questionIndex ?? questionIndexRef.current
    stateRef.current = nextState
    setState(nextState)
    setQuestionText(payload.text || '')
    const nextHintLevel = Math.min(3, Math.max(0, Number(payload.hintLevel) || 0))
    setHintLevel(nextHintLevel)
    if (nextState === 'ASK' && nextHintLevel === 0) setHints([])
    if (Array.isArray(payload.hints)) {
      setHints(payload.hints.slice(0, 3))
    } else if (payload.hintText || (nextState === 'HINT' && payload.text)) {
      setHints((current) => {
        const updated = [...current]
        updated[Math.max(0, Math.min(2, nextHintLevel - 1))] = payload.hintText || payload.text
        return updated
      })
    }
    setCoaching(payload.coaching || null)
    setQuestionIndex(payload.questionIndex || 0)
    setTotalQuestions(payload.totalQuestions || 0)
    setRemainingSec(payload.remainingSec || 0)
    setError(null)
    setTranscript((current) => ({ partial: '', final: current.final }))

    if (SPEAKING_STATES.has(nextState)) {
      muteCapture()
      stopPlayback()

      if (payload.audioBase64) {
        playAudio(payload.audioBase64, nextState, payload.text || '')
      } else {
        speakFallback(payload.text || '', nextState)
      }
    } else if (nextState === 'LISTEN') {
      initialSilenceSentRef.current = false
      stopPlayback()
      beginCapture()
    } else {
      muteCapture()
    }

    if (nextState === 'WRAPUP' && !wrapupStartedRef.current) {
      wrapupStartedRef.current = true
      stopCapture()
      stopPlayback()

      if (payload.audioBase64) {
        playAudio(payload.audioBase64, nextState, payload.text || '')
      } else if (payload.text) {
        speakFallback(payload.text, nextState)
      } else {
        completeTts(nextState)
      }
    }
  }, [beginCapture, completeTts, muteCapture, playAudio, speakFallback, stopCapture, stopPlayback, stopRecording])

  const attachSocketListeners = useCallback((socket) => {
    socket.removeAllListeners('interview:state')
    socket.removeAllListeners('interview:transcript')
    socket.removeAllListeners('interview:error')
    socket.removeAllListeners('disconnect')
    socket.removeAllListeners('connect')
    socket.removeAllListeners('reconnect')
    socket.removeAllListeners('connect_error')

    socket.on('connect', () => {
      setConnectionStatus('connected')
      if (sessionIdRef.current) {
        socket.emit('interview:start', { sessionId: sessionIdRef.current })
      }
    })
    socket.on('disconnect', () => setConnectionStatus('reconnecting'))
    socket.on('connect_error', () => setConnectionStatus('reconnecting'))
    socket.on('interview:state', handleInterviewState)
    socket.on('interview:transcript', (payload) => {
      const isListening = stateRef.current === 'LISTEN'
      const commandMatch = isListening ? matchVoiceCommand(payload?.text || '') : null
      if (isListening && !payload?.isFinal && commandMatch?.type === 'command') {
        partialVoiceCommandRef.current = {
          key: `${commandMatch.command}:${commandMatch.phrase}`,
        }
      }

      setTranscript((current) => payload?.isFinal
        ? { partial: '', final: `${current.final} ${payload.text || ''}`.trim() }
        : { ...current, partial: payload?.text || '' })

      if (payload?.isFinal && isListening) {
        const finalMatch = matchVoiceCommand(payload.text || '')
        if (finalMatch.type === 'command') {
          const key = `${finalMatch.command}:${finalMatch.phrase}`
          const wasHandled = lastVoiceCommandRef.current.key === key
            && Date.now() - lastVoiceCommandRef.current.at < 600
          lastVoiceCommandRef.current = { key, at: Date.now() }
          partialVoiceCommandRef.current = null
          if (!wasHandled) voiceCommandHandlerRef.current?.(finalMatch.command)
        } else {
          partialVoiceCommandRef.current = null
        }
      }
    })
    socket.on('interview:error', (payload) => {
      setError(payload?.message || 'The interview encountered an error.')
    })
  }, [handleInterviewState])

  const startInterview = useCallback(async (nextSetup) => {
    if (startPromiseRef.current) return startPromiseRef.current

    const promise = (async () => {
      if (!nextSetup) throw new Error('Interview setup is required.')

      const interviewSetup = {
        ...nextSetup,
        mode: nextSetup.mode || (preferredMode === 'text' ? 'Text' : 'Voice'),
      }
      setSetup(interviewSetup)
      setupRef.current = interviewSetup
      setError(null)
      wrapupStartedRef.current = false

      const token = localStorage.getItem('talkready-token')
      const socket = connectSocket(token)
      socketRef.current = socket
      attachSocketListeners(socket)

      const payload = {
        ...(interviewSetup.sessionId
          ? { sessionId: interviewSetup.sessionId }
          : {
              noteSetId: interviewSetup.noteSetId,
              style: interviewSetup.style,
              questionCount: interviewSetup.questionCount,
              mode: interviewSetup.mode,
            }),
      }

      return new Promise((resolve, reject) => {
        socket.timeout(10000).emit('interview:start', payload, (ackError, ack) => {
          if (ackError) {
            setConnectionStatus('offline')
            setError('Could not start the interview.')
            reject(new Error('Interview start timed out'))
            return
          }

          if (!ack?.sessionId) {
            setError('The server did not return a session ID.')
            reject(new Error('Missing interview session ID'))
            return
          }

          setSessionId(ack.sessionId)
          sessionIdRef.current = ack.sessionId
          localStorage.setItem('talkready-current-session', ack.sessionId)
          resolve(ack.sessionId)
        })
      })
    })()

    startPromiseRef.current = promise
    try {
      return await promise
    } finally {
      startPromiseRef.current = null
    }
  }, [attachSocketListeners, preferredMode])

  const configureInterview = useCallback((nextSetup) => {
    if (!nextSetup) throw new Error('Interview setup is required.')
    stopCapture()
    stopPlayback()
    disconnectSocket()
    setSetup(nextSetup)
    setupRef.current = nextSetup
    setSessionId(null)
    sessionIdRef.current = null
    setState(null)
    stateRef.current = null
    setQuestionText('')
    setQuestionIndex(0)
    questionIndexRef.current = 0
    setTotalQuestions(0)
    setRemainingSec(0)
    setTranscript({ partial: '', final: '' })
    setCoaching(null)
    setHintLevel(0)
    setHints([])
    setMicMuted(true)
    setIsPaused(false)
    isPausedRef.current = false
    setError(null)
    setConnectionStatus('offline')
    wrapupStartedRef.current = false
    initialSilenceSentRef.current = false
    questionIdRef.current = null
    setVoiceStopRequested(false)
    localStorage.removeItem('talkready-current-session')
  }, [stopCapture, stopPlayback])

  const sendTextAnswer = useCallback((text) => {
    if (!text?.trim()) return
    socketRef.current?.emit('interview:answer_text', { text: text.trim() })
  }, [])

  const sendCommand = useCallback((command) => {
    if (!['repeat', 'hint', 'skip', 'pause', 'resume', 'stop', 'slower', 'faster'].includes(command)) {
      return
    }

    socketRef.current?.emit('interview:command', { command })
    if (command === 'pause') {
      isPausedRef.current = true
      setIsPaused(true)
      stopPlayback()
      if (captureRef.current) captureRef.current.setEnabled(false)
    }
    if (command === 'resume') {
      isPausedRef.current = false
      setIsPaused(false)
      if (stateRef.current === 'LISTEN') beginCapture()
    }
  }, [beginCapture, stopPlayback])

  const handleVoiceCommand = useCallback((command) => {
    if (command === 'end-turn') {
      muteCapture()
      socketRef.current?.emit('interview:listen_end', { reason: 'manual' })
      setLastVoiceCommandLabel('Done')
      return
    }
    if (command === 'confirm-stop') {
      setVoiceStopRequested(true)
      setLastVoiceCommandLabel('Stop interview')
      return
    }

    sendCommand(command)
    setLastVoiceCommandLabel(command)
  }, [muteCapture, sendCommand])
  voiceCommandHandlerRef.current = handleVoiceCommand

  const [lastVoiceCommandLabel, setLastVoiceCommandLabel] = useState('')

  const confirmStop = useCallback(() => {
    setVoiceStopRequested(false)
    sendCommand('stop')
  }, [sendCommand])

  const cancelStop = useCallback(() => setVoiceStopRequested(false), [])

  const switchToText = useCallback(() => {
    stopCapture()
    setupRef.current = setupRef.current ? { ...setupRef.current, mode: 'Text' } : { mode: 'Text' }
    setSetup(setupRef.current)
  }, [stopCapture])

  const setRecordingEnabled = useCallback((enabled) => {
    const shouldSave = Boolean(enabled)
    setRecordingEnabledState(shouldSave)
    localStorage.setItem('talkready-save-recordings', String(shouldSave))
    if (!shouldSave) stopRecording()
    else if (stateRef.current === 'LISTEN' && captureRef.current) {
      startRecording(captureRef.current.stream)
    }
  }, [startRecording, stopRecording])

  const setPreferredMode = useCallback((mode) => {
    const preference = mode === 'text' ? 'text' : 'voice'
    setPreferredModeState(preference)
    localStorage.setItem('talkready-preferred-mode', preference)
  }, [])

  const resetPreferences = useCallback(() => {
    setRecordingEnabledState(false)
    setPreferredModeState('voice')
    stopRecording()
    localStorage.removeItem('talkready-save-recordings')
    localStorage.removeItem('talkready-preferred-mode')
  }, [stopRecording])

  useEffect(() => {
    if (isPaused || !sessionId || !state) return undefined
    const interval = window.setInterval(() => {
      setRemainingSec((seconds) => Math.max(0, seconds - 1))
    }, 1000)
    return () => window.clearInterval(interval)
  }, [isPaused, sessionId, state])

  useEffect(() => () => {
    stopCapture()
    stopPlayback()
    disconnectSocket()
  }, [stopCapture, stopPlayback])

  const value = useMemo(() => ({
    setup,
    sessionId,
    state,
    questionText,
    hintLevel,
    hints,
    transcript,
    micStream,
    coaching,
    questionIndex,
    totalQuestions,
    remainingSec,
    micMuted,
    recordingEnabled,
    preferredMode,
    connectionStatus,
    error,
    isPaused,
    voiceStopRequested,
    lastVoiceCommandLabel,
    startInterview,
    configureInterview,
    sendTextAnswer,
    sendCommand,
    confirmStop,
    cancelStop,
    switchToText,
    setRecordingEnabled,
    setPreferredMode,
    resetPreferences,
  }), [
    setup,
    sessionId,
    state,
    questionText,
    hintLevel,
    hints,
    transcript,
    micStream,
    coaching,
    questionIndex,
    totalQuestions,
    remainingSec,
    micMuted,
    recordingEnabled,
    preferredMode,
    connectionStatus,
    error,
    isPaused,
    voiceStopRequested,
    lastVoiceCommandLabel,
    startInterview,
    configureInterview,
    sendTextAnswer,
    sendCommand,
    confirmStop,
    cancelStop,
    switchToText,
    setRecordingEnabled,
    setPreferredMode,
    resetPreferences,
  ])

  return (
    <InterviewContext.Provider value={value}>
      {children}
    </InterviewContext.Provider>
  )
}

export function useInterview() {
  const context = useContext(InterviewContext)
  if (!context) throw new Error('useInterview must be used inside InterviewProvider')
  return context
}

export function useOptionalInterview() {
  return useContext(InterviewContext)
}
