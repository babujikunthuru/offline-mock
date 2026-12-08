import { useCallback, useEffect, useRef, useState } from 'react'
import { AUTH_TOKEN_KEY } from '../api/axiosClient'
import { connectSocket } from '../api/socketClient'
import { startCapture } from '../utils/audio'
import { createAssistantAudioPlayer } from '../utils/assistantVoiceAudio'

const CONNECT_TIMEOUT_MS = 12000

export default function useAssistantLiveVoice({ conversationId, responseLanguage, onTurn, onTranscript }) {
  const [state, setState] = useState('IDLE')
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState('')
  const activeRef = useRef(false)
  const socketRef = useRef(null)
  const captureRef = useRef(null)
  const playerRef = useRef(null)
  const handlersRef = useRef(null)
  const openingRef = useRef(false)
  const reconnectReadyRef = useRef(false)
  const stateRef = useRef(state)
  const pcmFramesRef = useRef([])
  const pcmBytesRef = useRef(0)
  const pendingAudioRef = useRef(0)
  const turnCompleteRef = useRef(false)
  stateRef.current = state

  const sendPcmBatch = useCallback((flush = false) => {
    const socket = socketRef.current
    if (!socket?.connected || !pcmBytesRef.current || (!flush && pcmBytesRef.current < 3200)) return
    const batch = new Uint8Array(pcmBytesRef.current)
    let offset = 0
    pcmFramesRef.current.forEach((frame) => {
      batch.set(new Uint8Array(frame), offset)
      offset += frame.byteLength
    })
    pcmFramesRef.current = []
    pcmBytesRef.current = 0
    socket.emit('assistant:voice:audio', batch)
  }, [])

  const teardownAudio = useCallback(async () => {
    captureRef.current?.stop()
    captureRef.current = null
    if (playerRef.current) {
      await playerRef.current.close().catch(() => {})
      playerRef.current = null
    }
  }, [])

  const startMicrophone = useCallback(async () => {
    if (captureRef.current || !activeRef.current) return
    captureRef.current = await startCapture({
      silenceEndMs: 1800,
      onPcm(pcm) {
        if (activeRef.current && !muted) {
          pcmFramesRef.current.push(pcm)
          pcmBytesRef.current += pcm.byteLength
          sendPcmBatch()
        }
      },
      onSpeechStart() {
        if (activeRef.current) setState('STUDENT_SPEAKING')
      },
      onSpeechEnd() {
        if (activeRef.current) {
          sendPcmBatch(true)
          setState('PROCESSING')
        }
      },
      onInitialSilence() {
        if (activeRef.current && stateRef.current !== 'AI_SPEAKING') setState('LISTENING')
      },
    })
    if (muted) captureRef.current.setEnabled(false)
  }, [muted, sendPcmBatch])

  const openServerSession = useCallback(async () => {
    const socket = socketRef.current
    if (!activeRef.current || !socket?.connected || openingRef.current) return
    openingRef.current = true
    setState('CONNECTING')
    try {
      if (!playerRef.current) playerRef.current = createAssistantAudioPlayer()
      const result = await new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error('Timed out connecting to Gemini Live.')), CONNECT_TIMEOUT_MS)
        socket.emit('assistant:voice:start', { conversationId, responseLanguage }, (response) => {
          window.clearTimeout(timeout)
          resolve(response)
        })
      })
      if (!result?.ok) {
        const failure = new Error(result?.error?.message || 'Gemini Live is unavailable.')
        failure.code = result?.error?.code
        throw failure
      }
      if (activeRef.current) {
        await startMicrophone()
        setState('LISTENING')
      }
    } finally {
      openingRef.current = false
    }
  }, [conversationId, responseLanguage, startMicrophone])

  const removeSocketHandlers = useCallback(() => {
    const socket = socketRef.current
    const handlers = handlersRef.current
    if (!socket || !handlers) return
    Object.entries(handlers).forEach(([event, handler]) => socket.off(event, handler))
    handlersRef.current = null
  }, [])

  const stop = useCallback(async (message = 'Voice conversation stopped.') => {
    const socket = socketRef.current
    activeRef.current = false
    pcmFramesRef.current = []
    pcmBytesRef.current = 0
    setState('IDLE')
    removeSocketHandlers()
    if (socket?.connected) socket.emit('assistant:voice:stop')
    await teardownAudio()
    setMuted(false)
    setError(message)
  }, [removeSocketHandlers, teardownAudio])

  const start = useCallback(async () => {
    if (!conversationId || activeRef.current) return false
    if (
      !(window.AudioContext || window.webkitAudioContext)
      || !navigator.mediaDevices
      || typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      const message = 'Live audio is unavailable in this browser. Switching to speech recognition and Gemini text chat.'
      setError(message)
      return { fallback: true, message }
    }
    const token = window.localStorage.getItem(AUTH_TOKEN_KEY)
    if (!token) {
      setState('ERROR')
      setError('Your session has expired. Sign in again to start voice chat.')
      return { failed: true, message: 'Your session has expired. Sign in again to start voice chat.' }
    }
    activeRef.current = true
    openingRef.current = false
    setError('')
    setState('CONNECTING')
    try {
      playerRef.current = createAssistantAudioPlayer()
      const socket = connectSocket(token)
      socketRef.current = socket
      const handlers = {
        connect: () => {
          if (!reconnectReadyRef.current) return
          void openServerSession().catch((reason) => {
          if (activeRef.current) {
            setState('ERROR')
            setError(reason.message || 'Unable to reconnect to the voice assistant.')
          }
          })
        },
        disconnect: () => {
          if (!activeRef.current) return
          void teardownAudio()
          setState('DISCONNECTED')
        },
        'assistant:voice:state': (event) => {
          if (!event?.state) return
          if (event.state === 'LISTENING') turnCompleteRef.current = true
          if (event.state === 'INTERRUPTED') {
            playerRef.current?.interrupt()
            pendingAudioRef.current = 0
            setState('INTERRUPTED')
          } else if (event.state !== 'LISTENING' || pendingAudioRef.current === 0) {
            setState(event.state)
          }
        },
        'assistant:voice:transcript': (event) => onTranscript?.(event),
        'assistant:voice:audio': (event) => {
          const bytes = event instanceof ArrayBuffer
            ? new Uint8Array(event)
            : event instanceof Uint8Array
              ? event
              : new Uint8Array(event?.data || [])
          let binary = ''
          for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index])
          if (binary && playerRef.current) {
            turnCompleteRef.current = false
            pendingAudioRef.current += 1
            setState('AI_SPEAKING')
            void playerRef.current.play(window.btoa(binary)).catch(() => {
              setState('ERROR')
              setError('The AI audio response could not be played. Check your audio output device.')
            }).finally(() => {
              pendingAudioRef.current = Math.max(0, pendingAudioRef.current - 1)
              if (pendingAudioRef.current === 0 && turnCompleteRef.current && activeRef.current) {
                setState('LISTENING')
              }
            })
          }
        },
        'assistant:voice:turn': (event) => {
          turnCompleteRef.current = true
          onTurn?.(event)
          if (pendingAudioRef.current === 0) setState('LISTENING')
        },
        'assistant:voice:error': (event) => {
          setError(event?.message || 'The live voice session encountered an error.')
          if (event?.code === 'LIVE_SESSION_ERROR' || event?.code === 'LIVE_API_UNAVAILABLE') setState('DISCONNECTED')
        },
      }
      handlersRef.current = handlers
      Object.entries(handlers).forEach(([event, handler]) => socket.on(event, handler))
      if (socket.connected) await openServerSession()
      else await new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error('Timed out connecting to the backend.')), CONNECT_TIMEOUT_MS)
        const onConnect = () => { window.clearTimeout(timeout); socket.off('connect', onConnect); resolve() }
        const onError = () => { window.clearTimeout(timeout); socket.off('connect', onConnect); reject(new Error('The authenticated backend socket could not connect.')) }
        socket.once('connect', onConnect)
        socket.once('connect_error', onError)
      }).then(openServerSession)
      reconnectReadyRef.current = true
      return { started: true }
    } catch (reason) {
      if (socketRef.current?.connected) socketRef.current.emit('assistant:voice:stop')
      await teardownAudio()
      if (reason.code === 'LIVE_API_UNAVAILABLE' || reason.code === 'GEMINI_NOT_CONFIGURED') {
        removeSocketHandlers()
        activeRef.current = false
        setState('IDLE')
        const message = 'Gemini Live is unavailable. Switching to speech recognition and Gemini text chat.'
        setError(message)
        return { fallback: true, message }
      }
      activeRef.current = false
      reconnectReadyRef.current = false
      removeSocketHandlers()
      setState('ERROR')
      const message = reason.name === 'NotAllowedError' || reason.code === 'PermissionDeniedError'
        ? 'Microphone access was denied. Allow microphone access in your browser settings, then try again.'
        : reason.message || 'Could not start voice chat.'
      if (reason.name === 'UnsupportedAudioWorkletError' || /Web Audio playback|AudioWorklet|Web Audio support/i.test(message)) {
        socketRef.current?.emit('assistant:voice:stop')
        setState('IDLE')
        const fallbackMessage = 'This browser cannot stream Gemini Live audio. Switching to browser speech recognition and Gemini text chat.'
        setError(fallbackMessage)
        return { fallback: true, message: fallbackMessage }
      }
      setError(message)
      return { failed: true, message }
    }
  }, [conversationId, onTranscript, onTurn, openServerSession, removeSocketHandlers, teardownAudio])

  const toggleMute = useCallback(() => {
    const nextMuted = !muted
    setMuted(nextMuted)
    captureRef.current?.setEnabled(!nextMuted)
    if (nextMuted) sendPcmBatch(true)
    socketRef.current?.emit('assistant:voice:mute', nextMuted)
    if (!nextMuted && activeRef.current) setState('LISTENING')
  }, [muted, sendPcmBatch])

  const interrupt = useCallback(() => {
    playerRef.current?.interrupt()
    if (activeRef.current) setState('INTERRUPTED')
  }, [])

  useEffect(() => () => {
    activeRef.current = false
    reconnectReadyRef.current = false
    if (socketRef.current?.connected) socketRef.current.emit('assistant:voice:stop')
    removeSocketHandlers()
    void teardownAudio()
  }, [removeSocketHandlers, teardownAudio])

  return { state, muted, error, start, stop, toggleMute, interrupt, setError };
}
