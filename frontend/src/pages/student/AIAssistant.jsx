import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import hljs from 'highlight.js/lib/core'
import javascript from 'highlight.js/lib/languages/javascript'
import python from 'highlight.js/lib/languages/python'
import json from 'highlight.js/lib/languages/json'
import xml from 'highlight.js/lib/languages/xml'
import css from 'highlight.js/lib/languages/css'
import 'highlight.js/styles/github-dark.css'
import axiosClient, { AUTH_TOKEN_KEY } from '../../api/axiosClient'
import useAssistantLiveVoice from '../../hooks/useAssistantLiveVoice'

const VOICE_SILENCE_TIMEOUT_MS = 1800
const RECOGNITION_RESTART_DELAY_MS = 300
const MAX_RECOGNITION_RESTARTS = 8

hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('python', python)
hljs.registerLanguage('json', json)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('css', css)

function renderMessage(content) {
  const parts = content.split(/```([a-zA-Z0-9+#.-]*)\n?([\s\S]*?)```/g)
  const rendered = []
  for (let index = 0; index < parts.length; index += 3) {
    if (parts[index]) {
      rendered.push(
        <p key={`text-${index}`} className="whitespace-pre-wrap leading-7">
          {parts[index]}
        </p>,
      )
    }
    if (parts[index + 2] !== undefined) {
      const code = parts[index + 2].trimEnd()
      const requestedLanguage = parts[index + 1].toLowerCase()
      const language = {
        js: 'javascript',
        jsx: 'javascript',
        ts: 'javascript',
        tsx: 'javascript',
        py: 'python',
        html: 'xml',
      }[requestedLanguage] || requestedLanguage
      const highlighted = hljs.getLanguage(language)
        ? hljs.highlight(code, { language }).value
        : hljs.highlightAuto(code).value
      rendered.push(
        <pre
          key={`code-${index}`}
          className="my-3 overflow-x-auto rounded-xl bg-slate-950 p-4 text-sm text-slate-100"
        >
          <code
            data-language={language || undefined}
            dangerouslySetInnerHTML={{ __html: highlighted }}
          />
        </pre>,
      )
    }
  }
  return rendered
}

function speechRecognitionConstructor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition
    || globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition || null
}

function speechChunks(text) {
  const sentences = text.match(/[^.!?।。！？]+[.!?।。！？]*\s*/gu) || [text]
  return sentences.flatMap((sentence) => {
    const chunks = []
    let remaining = sentence.trim()
    while (remaining.length > 240) {
      let splitAt = remaining.lastIndexOf(' ', 240)
      if (splitAt < 1) splitAt = 240
      chunks.push(remaining.slice(0, splitAt).trim())
      remaining = remaining.slice(splitAt).trim()
    }
    if (remaining) chunks.push(remaining)
    return chunks
  })
}

async function streamAssistantResponse({
  conversationId,
  content,
  interviewContext,
  responseLanguage,
  onDelta,
}) {
  const apiBase = (axiosClient.defaults.baseURL || '/api').replace(/\/+$/, '')
  const token = localStorage.getItem(AUTH_TOKEN_KEY)
  const response = await fetch(`${apiBase}/assistant/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ content, interviewContext, responseLanguage }),
  })
  if (!response.ok) {
    let message = 'The assistant could not complete your request.'
    try {
      const payload = await response.json()
      message = payload.error?.message || message
    } catch {
      if (response.statusText) message = response.statusText
    }
    if (response.status === 401) {
      localStorage.removeItem(AUTH_TOKEN_KEY)
      window.dispatchEvent(new CustomEvent('talkready:unauthorized'))
    }
    throw new Error(message)
  }
  if (!response.body) {
    throw new Error('This browser cannot read streaming AI responses. Please use another browser.')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  let complete = null
  let streamError = null
  const consumeFrame = (frame) => {
    const eventName = frame.match(/^event:\s*(\S+)/m)?.[1] || 'message'
    const dataLine = frame.match(/^data:\s*(.*)$/m)?.[1]
    if (!dataLine) return
    const data = JSON.parse(dataLine)
    if (eventName === 'delta' && typeof data.text === 'string') onDelta(data.text)
    if (eventName === 'complete') complete = data
    if (eventName === 'error') streamError = new Error(data.message || 'AI generation failed.')
  }
  try {
    while (true) {
      const { value, done } = await reader.read()
      pending += decoder.decode(value || new Uint8Array(), { stream: !done })
      const frames = pending.split(/\r?\n\r?\n/)
      pending = frames.pop() || ''
      frames.forEach(consumeFrame)
      if (done) break
    }
  } finally {
    reader.releaseLock()
  }
  if (streamError) throw streamError
  if (!complete) throw new Error('The AI response stream ended before it was saved.')
  return complete
}

export default function AIAssistant() {
  const location = useLocation()
  const navigate = useNavigate()
  const interviewContext = location.state?.interviewContext || ''
  const [conversations, setConversations] = useState([])
  const [conversationId, setConversationId] = useState('')
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [language, setLanguage] = useState('en-US')
  const [responseLanguage, setResponseLanguage] = useState('auto')
  const [loading, setLoading] = useState(true)
  const [aiServiceAvailable, setAiServiceAvailable] = useState(null)
  const [sending, setSending] = useState(false)
  const [voiceConversationActive, setVoiceConversationActive] = useState(false)
  const [voicePhase, setVoicePhaseState] = useState('idle')
  const [error, setError] = useState('')
  const [voiceMessage, setVoiceMessage] = useState('')
  const [liveAssistantTranscript, setLiveAssistantTranscript] = useState('')
  const recognitionRef = useRef(null)
  const silenceTimerRef = useRef(null)
  const restartTimerRef = useRef(null)
  const messageListRef = useRef(null)
  const messagesRef = useRef([])
  const conversationIdRef = useRef('')
  const sendingRef = useRef(false)
  const voiceConversationRef = useRef(false)
  const voicePhaseRef = useRef('idle')
  const finalTranscriptRef = useRef('')
  const interimTranscriptRef = useRef('')
  const restartAttemptsRef = useRef(0)
  const pendingSpeechRef = useRef(0)
  const voiceResponseDoneRef = useRef(false)
  const speechGenerationRef = useRef(0)
  const speechFailedRef = useRef(false)
  const languageRef = useRef(language)
  const responseLanguageRef = useRef(responseLanguage)
  const useLiveVoiceRef = useRef(false)

  const liveVoice = useAssistantLiveVoice({
    conversationId,
    responseLanguage,
    onTranscript(event) {
      if (event.role === 'user') setInput(event.text || '')
      if (event.role === 'assistant') setLiveAssistantTranscript(event.text || '')
    },
    onTurn(event) {
      const next = [...messagesRef.current]
      if (event.userText) next.push({ role: 'user', content: event.userText })
      if (event.assistantText) next.push({ role: 'assistant', content: event.assistantText })
      updateMessages(next)
      setInput('')
      setLiveAssistantTranscript('')
      if (event.title) {
        setConversations((current) => current.map((item) => (
          String(item._id) === conversationIdRef.current
            ? { ...item, title: event.title, updatedAt: event.updatedAt }
            : item
        )))
      }
    },
  })
  const liveVoiceConnected = [
    'LISTENING',
    'STUDENT_SPEAKING',
    'PROCESSING',
    'AI_SPEAKING',
    'INTERRUPTED',
  ].includes(liveVoice.state)

  function updateMessages(nextMessages) {
    messagesRef.current = nextMessages
    setMessages(nextMessages)
  }

  function updateConversationId(nextId) {
    conversationIdRef.current = nextId
    setConversationId(nextId)
  }

  function setVoiceConversation(active) {
    voiceConversationRef.current = active
    setVoiceConversationActive(active)
    if (!active && voicePhaseRef.current !== 'error') setVoicePhase('idle')
  }

  function setVoicePhase(phase) {
    voicePhaseRef.current = phase
    setVoicePhaseState(phase)
  }

  function speechLanguageFor(text) {
    if (
      responseLanguageRef.current === 'te'
      || (responseLanguageRef.current === 'auto' && /[\u0c00-\u0c7f]/.test(text))
    ) {
      return 'te-IN'
    }
    if (responseLanguageRef.current === 'en') return 'en-US'
    return languageRef.current
  }

  function clearVoiceTimers() {
    window.clearTimeout(silenceTimerRef.current)
    window.clearTimeout(restartTimerRef.current)
    silenceTimerRef.current = null
    restartTimerRef.current = null
  }

  function failVoiceConversation(message) {
    clearVoiceTimers()
    voiceConversationRef.current = false
    setVoiceConversationActive(false)
    recognitionRef.current?.stop()
    recognitionRef.current = null
    window.speechSynthesis?.cancel()
    speechGenerationRef.current += 1
    pendingSpeechRef.current = 0
    voiceResponseDoneRef.current = false
    setVoicePhase('error')
    setVoiceMessage(message)
  }

  function scheduleRecognitionRestart(delay = RECOGNITION_RESTART_DELAY_MS) {
    if (
      !voiceConversationRef.current
      || sendingRef.current
      || pendingSpeechRef.current > 0
      || restartTimerRef.current
      || voicePhaseRef.current === 'processing'
      || voicePhaseRef.current === 'speaking'
    ) return
    if (restartAttemptsRef.current >= MAX_RECOGNITION_RESTARTS) {
      failVoiceConversation('Speech recognition stopped repeatedly. Restart the voice conversation or type your question.')
      return
    }
    restartAttemptsRef.current += 1
    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null
      if (voiceConversationRef.current && !recognitionRef.current && !sendingRef.current) {
        startListening()
      }
    }, delay)
  }

  function resumeListeningAfterSpeech() {
    if (
      !voiceConversationRef.current ||
      !voiceResponseDoneRef.current ||
      pendingSpeechRef.current > 0 ||
      sendingRef.current
    ) return
    voiceResponseDoneRef.current = false
    setVoicePhase('listening')
    scheduleRecognitionRestart(250)
  }

  function speakVoiceResponse(text) {
    if (!voiceConversationRef.current) return
    const chunks = speechChunks(text.trim())
    if (!chunks.length || !window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setVoiceMessage('The text answer is ready. Speech playback is unavailable; listening will continue.')
      voiceResponseDoneRef.current = true
      resumeListeningAfterSpeech()
      return
    }

    speechGenerationRef.current += 1
    const generation = speechGenerationRef.current
    pendingSpeechRef.current = chunks.length
    speechFailedRef.current = false
    clearVoiceTimers()
    recognitionRef.current?.stop()
    window.speechSynthesis.cancel()
    setVoicePhase('speaking')
    setVoiceMessage('AI is speaking. The microphone will resume when the answer finishes.')

    chunks.forEach((chunk) => {
      const utterance = new window.SpeechSynthesisUtterance(chunk)
      utterance.lang = speechLanguageFor(chunk)
      let finished = false
      const completeChunk = (failed = false) => {
        if (finished || generation !== speechGenerationRef.current) return
        finished = true
        speechFailedRef.current ||= failed
        pendingSpeechRef.current = Math.max(0, pendingSpeechRef.current - 1)
        if (pendingSpeechRef.current === 0) {
          if (speechFailedRef.current) {
            setVoiceMessage('The text answer is ready, but browser speech playback failed. Listening will continue.')
          } else {
            setVoiceMessage('AI finished speaking. Listening again.')
          }
          resumeListeningAfterSpeech()
        }
      }
      utterance.onend = () => completeChunk()
      utterance.onerror = () => completeChunk(true)
      try {
        window.speechSynthesis.speak(utterance)
      } catch {
        completeChunk(true)
      }
    })
  }

  async function loadConversation(id) {
    setError('')
    const conversation = await axiosClient.get(`/assistant/conversations/${id}`)
    updateConversationId(String(conversation._id))
    updateMessages(conversation.messages || [])
  }

  useEffect(() => {
    let active = true
    axiosClient.get('/health')
      .then((health) => {
        if (active) setAiServiceAvailable(health?.aiBridge === true)
      })
      .catch(() => {
        if (active) setAiServiceAvailable(false)
      })
    axiosClient.get('/assistant/conversations')
      .then(async (rows) => {
        if (!active) return
        setConversations(rows)
        if (rows.length) {
          await loadConversation(String(rows[0]._id))
        } else {
          const conversation = await axiosClient.post('/assistant/conversations', {})
          if (!active) return
          setConversations([conversation])
          updateConversationId(String(conversation._id))
          updateMessages([])
        }
      })
      .catch((reason) => {
        if (active) setError(reason.message || 'Unable to load assistant conversations.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      voiceConversationRef.current = false
      clearVoiceTimers()
      speechGenerationRef.current += 1
      recognitionRef.current?.stop()
      window.speechSynthesis?.cancel()
    }
  }, [])

  useEffect(() => {
    if (messageListRef.current) {
      messageListRef.current.scrollTop = messageListRef.current.scrollHeight
    }
  }, [messages, sending])

  async function startNewChat() {
    setError('')
    if (voiceConversationRef.current) stopVoiceConversation()
    try {
      const conversation = await axiosClient.post('/assistant/conversations', {})
      setConversations((current) => [conversation, ...current])
      updateConversationId(String(conversation._id))
      updateMessages([])
    } catch (reason) {
      setError(reason.message || 'Unable to start a new chat.')
    }
  }

  async function clearChat() {
    if (!conversationId || !window.confirm('Clear all messages in this chat? This cannot be undone.')) return
    setError('')
    if (voiceConversationRef.current) stopVoiceConversation()
    try {
      const conversation = await axiosClient.delete(`/assistant/conversations/${conversationId}`)
      updateMessages(conversation.messages || [])
      setConversations((current) => current.map((item) => (
        String(item._id) === conversationId
          ? { ...item, title: 'New chat', updatedAt: conversation.updatedAt }
          : item
      )))
    } catch (reason) {
      setError(reason.message || 'Unable to clear this chat.')
    }
  }

  async function submitMessage(rawContent) {
    const content = rawContent.trim()
    const activeConversationId = conversationIdRef.current
    if (!content || sendingRef.current || !activeConversationId) return
    setError('')
    sendingRef.current = true
    setSending(true)
    const userMessage = { role: 'user', content }
    const previousMessages = messagesRef.current
    let generatedText = ''
    voiceResponseDoneRef.current = false
    clearVoiceTimers()
    recognitionRef.current?.stop()
    if (voiceConversationRef.current) setVoicePhase('processing')
    updateMessages([...previousMessages, userMessage, { role: 'assistant', content: '' }])
    try {
      const completion = await streamAssistantResponse({
        conversationId: activeConversationId,
        content,
        interviewContext,
        responseLanguage: responseLanguageRef.current,
        onDelta: (delta) => {
          generatedText += delta
          updateMessages([
            ...previousMessages,
            userMessage,
            { role: 'assistant', content: generatedText },
          ])
        },
      })
      updateMessages([
        ...previousMessages,
        userMessage,
        { role: 'assistant', content: generatedText },
      ])
      if (voiceConversationRef.current) {
        voiceResponseDoneRef.current = true
        speakVoiceResponse(generatedText)
      }
      setInput('')
      setConversations((current) => current.map((item) => (
        String(item._id) === activeConversationId
          ? { ...item, title: completion.title, updatedAt: completion.updatedAt }
          : item
      )))
    } catch (reason) {
      updateMessages(previousMessages)
      voiceResponseDoneRef.current = false
      pendingSpeechRef.current = 0
      window.speechSynthesis?.cancel()
      setError(reason.message || 'The assistant could not complete your request.')
      if (voiceConversationRef.current) {
        setVoicePhase('listening')
        setVoiceMessage('The assistant could not answer. You can ask again.')
      }
    } finally {
      sendingRef.current = false
      setSending(false)
      if (
        voiceConversationRef.current
        && !recognitionRef.current
        && !restartTimerRef.current
        && pendingSpeechRef.current === 0
      ) {
        if (voiceResponseDoneRef.current) {
          resumeListeningAfterSpeech()
        } else if (voicePhaseRef.current !== 'speaking') {
          scheduleRecognitionRestart()
        }
      }
    }
  }

  function sendMessage(event) {
    event.preventDefault()
    void submitMessage(input)
  }

  function finalizeVoiceUtterance() {
    silenceTimerRef.current = null
    const transcript = [finalTranscriptRef.current, interimTranscriptRef.current]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!transcript || !voiceConversationRef.current || sendingRef.current) return
    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    setInput(transcript)
    setVoicePhase('processing')
    recognitionRef.current?.stop()
    void submitMessage(transcript)
  }

  function startListening() {
    if (!voiceConversationRef.current || recognitionRef.current || sendingRef.current) return
    const SpeechRecognition = speechRecognitionConstructor()
    if (!SpeechRecognition) {
      failVoiceConversation('Speech recognition is not supported in this browser. You can type your question instead.')
      return
    }
    const recognition = new SpeechRecognition()
    const finalSegments = new Map()
    const baseTranscript = finalTranscriptRef.current
    recognition.lang = languageRef.current
    recognition.interimResults = true
    recognition.continuous = true
    recognition.onresult = (event) => {
      restartAttemptsRef.current = 0
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index]
        if (result.isFinal) {
          const transcript = result[0]?.transcript?.trim()
          if (transcript) finalSegments.set(index, transcript)
        }
      }
      finalTranscriptRef.current = [
        baseTranscript,
        ...finalSegments.values(),
      ].filter(Boolean).join(' ').trim()
      interimTranscriptRef.current = Array.from(event.results)
        .filter((result) => !result.isFinal)
        .map((result) => result[0]?.transcript?.trim() || '')
        .filter(Boolean)
        .join(' ')
      const liveTranscript = [finalTranscriptRef.current, interimTranscriptRef.current]
        .filter(Boolean)
        .join(' ')
        .trim()
      setInput(liveTranscript)
      window.clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = liveTranscript
        ? window.setTimeout(finalizeVoiceUtterance, VOICE_SILENCE_TIMEOUT_MS)
        : null
    }
    recognition.onerror = (event) => {
      if (event.error === 'aborted' && !voiceConversationRef.current) return
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        failVoiceConversation('Microphone access was denied. Allow microphone access in your browser settings, then start the conversation again.')
        return
      }
      if (event.error === 'audio-capture') {
        failVoiceConversation('No microphone is available. Connect a microphone and start the conversation again.')
        return
      }
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setVoiceMessage(`Speech recognition error (${event.error || 'unknown'}). Retrying if possible.`)
      }
    }
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null
      if (voiceConversationRef.current && !sendingRef.current && pendingSpeechRef.current === 0) {
        if (!finalTranscriptRef.current && !interimTranscriptRef.current) {
          setVoiceMessage('No speech detected yet. Listening will continue.')
        }
        scheduleRecognitionRestart()
      }
    }
    recognitionRef.current = recognition
    setVoicePhase('listening')
    setVoiceMessage('Listening. Speak naturally; your question is sent after a short pause.')
    try {
      recognition.start()
    } catch {
      if (recognitionRef.current === recognition) recognitionRef.current = null
      failVoiceConversation('Unable to start speech recognition. Check microphone permissions and try again.')
    }
  }
  function stopVoiceConversation() {
    if (useLiveVoiceRef.current) {
      useLiveVoiceRef.current = false
      void liveVoice.stop('Voice conversation stopped.')
      setLiveVoiceConnected(false)
    }
    clearVoiceTimers()
    setVoiceConversation(false)
    recognitionRef.current?.stop()
    recognitionRef.current = null
    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    restartAttemptsRef.current = 0
    speechGenerationRef.current += 1
    window.speechSynthesis?.cancel()
    pendingSpeechRef.current = 0
    voiceResponseDoneRef.current = false
    setVoicePhase('idle')
    setVoiceMessage('Voice conversation stopped.')
  }

  async function startVoiceConversation() {
    setVoicePhase('connecting')
    setError('')
    setVoiceMessage('')
    setLiveAssistantTranscript('')
    const startResult = await liveVoice.start()
    if (startResult?.started) {
      useLiveVoiceRef.current = true
      restartAttemptsRef.current = 0
      setVoiceConversation(true)
      setVoicePhase('listening')
      setVoiceMessage('Connected to Gemini Live. Speak naturally; Gemini will detect when your turn ends.')
      return
    }
    if (startResult?.failed) {
      setVoicePhase('error')
      setVoiceMessage(startResult.message)
      return
    }
    liveVoice.setError('')
    setVoiceMessage(startResult?.message || 'Gemini Live is unavailable. Switching to browser speech recognition.')
    if (!speechRecognitionConstructor()) {
      setVoicePhase('error')
      setVoiceMessage('Speech recognition is not supported in this browser. You can type your question instead.')
      return
    }
    clearVoiceTimers()
    restartAttemptsRef.current = 0
    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    setVoiceConversation(true)
    startListening()
  }

  function toggleListening() {
    if (voiceConversationRef.current) {
      stopVoiceConversation()
      return
    }
    void startVoiceConversation()
  }

  function voiceStateLabel() {
    const state = liveVoice.state !== 'IDLE' && liveVoice.state !== 'ERROR'
      ? liveVoice.state
      : voicePhase.toUpperCase()
    return ({
      IDLE: 'Idle',
      CONNECTING: 'Connecting to Gemini Live…',
      LISTENING: 'Listening',
      STUDENT_SPEAKING: 'You are speaking',
      PROCESSING: 'Understanding your message',
      AI_SPEAKING: 'TalkReady AI is speaking',
      INTERRUPTED: 'AI response interrupted; listening',
      ERROR: 'Voice session error',
      DISCONNECTED: 'Disconnected; reconnecting',
      SPEAKING: 'TalkReady AI is speaking',
    })[state] || state
  }

  function speak(content) {
    if (voiceConversationRef.current) {
      speakVoiceResponse(content)
      return
    }
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setVoiceMessage('Text-to-speech is not supported in this browser.')
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new window.SpeechSynthesisUtterance(content)
    utterance.lang = speechLanguageFor(content)
    utterance.onerror = () => setVoiceMessage('The browser could not speak this response.')
    window.speechSynthesis.speak(utterance)
    setVoiceMessage('')
  }

  function voiceStatusMessage() {
    if (voicePhase === 'listening') return 'Listening for your question.'
    if (voicePhase === 'processing') return 'Question received. Waiting for the AI response.'
    if (voicePhase === 'speaking') return 'AI is speaking. The microphone will resume when the answer finishes.'
    if (voicePhase === 'error') return 'Voice conversation stopped because of an error.'
    return ''
  }

  async function copyMessage(content) {
    try {
      await navigator.clipboard.writeText(content)
      setVoiceMessage('Response copied.')
    } catch {
      setVoiceMessage('Clipboard access is unavailable in this browser.')
    }
  }

  const lastAssistantMessage = [...messages].reverse().find((message) => message.role === 'assistant')

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-700">TalkReady AI tutor</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">AI Assistant</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Talk naturally in English or Telugu about programming, studies, and everyday questions. Your conversations are saved to your account.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={startNewChat} className="min-h-11 rounded-xl bg-primary-700 px-4 py-2 font-semibold text-white">
            New chat
          </button>
          <button type="button" onClick={clearChat} disabled={!messages.length} className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700 disabled:opacity-50">
            Clear chat
          </button>
          <button type="button" onClick={() => navigate('/student/setup')} className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700">
            Mock Interview mode
          </button>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <h2 className="px-3 py-2 text-sm font-bold text-slate-800">Chat history</h2>
          <div className="space-y-1">
            {conversations.map((conversation) => (
              <button
                type="button"
                key={conversation._id}
                onClick={() => {
                  if (voiceConversationRef.current) stopVoiceConversation()
                  loadConversation(String(conversation._id)).catch((reason) => setError(reason.message))
                }}
                className={`w-full truncate rounded-xl px-3 py-2.5 text-left text-sm ${
                  String(conversation._id) === conversationId
                    ? 'bg-primary-50 font-semibold text-primary-800'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {conversation.title || 'New chat'}
              </button>
            ))}
            {!conversations.length && <p className="px-3 py-2 text-sm text-slate-500">No saved chats yet.</p>}
          </div>
        </aside>

        <section className="flex min-h-[65vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3">
            <div role="img" aria-label="TalkReady AI avatar" className={`flex h-11 w-11 items-center justify-center rounded-full bg-primary-100 font-bold text-primary-800 ${liveVoice.state === 'AI_SPEAKING' ? 'animate-pulse ring-4 ring-primary-100' : ''}`}>
              AI
            </div>
            <div>
              <p className="font-semibold text-slate-900">TalkReady AI</p>
              <p className="text-xs text-slate-500">Educational assistant · English and Telugu</p>
            </div>
          </div>
          {aiServiceAvailable === false && (
            <p className="m-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700 sm:mx-6">
              Local interview speech tools are offline. Assistant answers use the authenticated Gemini backend.
            </p>
          )}
          <div ref={messageListRef} aria-live="polite" className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
            {loading && <p role="status" className="text-sm text-slate-600">Loading conversation…</p>}
            {!loading && !messages.length && (
              <div className="mx-auto mt-12 max-w-lg text-center">
                <h2 className="text-xl font-bold text-slate-950">What would you like to learn?</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">Ask for step-by-step explanations, code reviews, debugging help, or examples.</p>
              </div>
            )}
            {messages.map((message, index) => (
              <article key={`${message.createdAt || index}-${index}`} className={`max-w-3xl ${message.role === 'user' ? 'ml-auto' : ''}`}>
                <div className={`rounded-2xl p-4 ${message.role === 'user' ? 'bg-primary-700 text-white' : 'bg-slate-50 text-slate-900'}`}>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide opacity-75">{message.role === 'user' ? 'You' : 'AI Assistant'}</p>
                  {renderMessage(message.content)}
                </div>
                {message.role === 'assistant' && (
                  <div className="mt-2 flex gap-2 text-xs">
                    <button type="button" onClick={() => copyMessage(message.content)} className="rounded-md px-2 py-1 font-semibold text-slate-600 hover:bg-slate-100">Copy</button>
                    <button type="button" onClick={() => speak(message.content)} className="rounded-md px-2 py-1 font-semibold text-slate-600 hover:bg-slate-100">Speak</button>
                  </div>
                )}
              </article>
            ))}
            {sending && <p role="status" className="text-sm font-medium text-slate-600">TalkReady AI is preparing an answer…</p>}
          </div>

          {error && <p role="alert" className="mx-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 sm:mx-6">{error}</p>}
          {(liveVoice.error || voiceMessage) && (
            <p
              role={liveVoice.error || voicePhase === 'error' ? 'alert' : 'status'}
              className="mx-4 mt-2 text-sm text-slate-600 sm:mx-6"
            >
              {liveVoice.error || voiceMessage}
            </p>
          )}
          <form onSubmit={sendMessage} className="border-t border-slate-200 p-4 sm:p-5">
            {interviewContext && (
              <p className="mb-3 rounded-lg bg-teal-50 p-3 text-xs leading-5 text-teal-900">
                Interview helper context is active. The assistant can explain this question but will not submit or evaluate your answer.
              </p>
            )}
            {liveAssistantTranscript && (
              <p className="mx-4 mt-2 text-sm text-slate-600" aria-live="polite">
                Live AI transcription: {liveAssistantTranscript}
              </p>
            )}
            <label htmlFor="assistant-message" className="sr-only">Ask the AI Assistant</label>
            <textarea
              id="assistant-message"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              rows={3}
              maxLength={10000}
              placeholder="Ask a programming question…"
              className="w-full resize-y rounded-xl border border-slate-300 p-3 text-slate-950 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
            />
            {voiceConversationActive && input && (
              <p className="mt-2 text-sm text-slate-600" aria-live="polite">
                Live student transcript: {input}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleListening}
                  aria-label={voiceConversationActive ? 'Stop voice conversation' : 'Start voice conversation'}
                  aria-pressed={voiceConversationActive}
                  disabled={loading || !conversationId || liveVoice.state === 'CONNECTING'}
                  className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
                >
                  {voiceConversationActive ? 'Stop voice conversation' : 'Start voice conversation'}
                </button>
                {voiceConversationActive && (
                  <>
                    <button type="button" onClick={liveVoice.toggleMute} disabled={!liveVoiceConnected} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">
                      {liveVoice.muted ? 'Unmute microphone' : 'Mute microphone'}
                    </button>
                    <button type="button" onClick={liveVoice.interrupt} disabled={!liveVoiceConnected || liveVoice.state !== 'AI_SPEAKING'} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">
                      Clear AI playback
                    </button>
                  </>
                )}
                <label className="text-sm text-slate-600">
                  <span className="sr-only">Speech input and voice language</span>
                  <select
                    value={language}
                    onChange={(event) => {
                      languageRef.current = event.target.value
                      setLanguage(event.target.value)
                    }}
                    disabled={voiceConversationActive}
                    className="min-h-10 rounded-lg border border-slate-300 bg-white px-2 disabled:opacity-60"
                  >
                    <option value="en-US">English</option>
                    <option value="te-IN">తెలుగు</option>
                  </select>
                </label>
                <label className="text-sm text-slate-600">
                  <span className="sr-only">Response language</span>
                  <select
                    aria-label="Response language"
                    value={responseLanguage}
                    disabled={voiceConversationActive}
                    onChange={(event) => {
                      responseLanguageRef.current = event.target.value
                      setResponseLanguage(event.target.value)
                    }}
                    className="min-h-10 rounded-lg border border-slate-300 bg-white px-2"
                  >
                    <option value="auto">Auto-detect</option>
                    <option value="en">English</option>
                    <option value="te">తెలుగు</option>
                  </select>
                </label>
                <button type="button" disabled={!lastAssistantMessage} onClick={() => speak(lastAssistantMessage?.content || '')} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">
                  Replay response
                </button>
                <button type="button" onClick={() => navigate('/student/setup')} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
                  Mock Interview mode
                </button>
                <button type="button" onClick={() => window.speechSynthesis?.pause()} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
                  Pause speaking
                </button>
                <button type="button" onClick={() => window.speechSynthesis?.resume()} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
                  Resume speaking
                </button>
                <button type="button" onClick={() => window.speechSynthesis?.cancel()} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
                  Stop speaking
                </button>
              </div>
              <button type="submit" disabled={!input.trim() || sending || loading || !conversationId} className="min-h-11 rounded-xl bg-primary-700 px-5 py-2.5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
                Send to AI
              </button>
            </div>
            {voiceConversationActive && (
              <div role="status" className="mt-3 flex items-center gap-3 text-sm text-teal-800" aria-live="polite">
                <span className={`h-3 w-3 rounded-full ${liveVoice.state === 'STUDENT_SPEAKING' ? 'animate-ping bg-emerald-500' : liveVoice.state === 'AI_SPEAKING' ? 'animate-pulse bg-blue-600' : liveVoice.state === 'PROCESSING' ? 'animate-pulse bg-amber-500' : 'bg-emerald-500'}`} />
                <span>
                  {liveVoice.state !== 'IDLE' && liveVoice.state !== 'ERROR'
                    ? `Gemini Live · ${voiceStateLabel()}`
                    : `Speech fallback · ${voiceStatusMessage()}`}
                </span>
              </div>
            )}
          </form>
        </section>
      </div>
    </main>
  )
}
