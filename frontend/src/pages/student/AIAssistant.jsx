import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import hljs from 'highlight.js/lib/core'
import javascript from 'highlight.js/lib/languages/javascript'
import python from 'highlight.js/lib/languages/python'
import json from 'highlight.js/lib/languages/json'
import xml from 'highlight.js/lib/languages/xml'
import css from 'highlight.js/lib/languages/css'
import 'highlight.js/styles/github-dark.css'
import axiosClient, { AUTH_TOKEN_KEY } from '../../api/axiosClient'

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
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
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
  const [listening, setListening] = useState(false)
  const [voiceConversationActive, setVoiceConversationActive] = useState(false)
  const [error, setError] = useState('')
  const [voiceMessage, setVoiceMessage] = useState('')
  const recognitionRef = useRef(null)
  const messageListRef = useRef(null)
  const messagesRef = useRef([])
  const conversationIdRef = useRef('')
  const sendingRef = useRef(false)
  const voiceConversationRef = useRef(false)
  const speechBufferRef = useRef('')
  const pendingSpeechRef = useRef(0)
  const voiceResponseDoneRef = useRef(false)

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
  }

  function speechLanguageFor(text) {
    if (responseLanguage === 'te' || (responseLanguage === 'auto' && /[\u0c00-\u0c7f]/.test(text))) {
      return 'te-IN'
    }
    if (responseLanguage === 'en') return 'en-US'
    return language
  }

  function resumeListeningAfterSpeech() {
    if (
      !voiceConversationRef.current ||
      !voiceResponseDoneRef.current ||
      pendingSpeechRef.current > 0
    ) return
    voiceResponseDoneRef.current = false
    window.setTimeout(() => {
      if (voiceConversationRef.current && !sendingRef.current) startListening()
    }, 250)
  }

  function enqueueSpeech(text) {
    if (!text.trim() || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return
    const utterance = new window.SpeechSynthesisUtterance(text.trim())
    utterance.lang = speechLanguageFor(text)
    const finished = () => {
      pendingSpeechRef.current = Math.max(0, pendingSpeechRef.current - 1)
      resumeListeningAfterSpeech()
    }
    utterance.onend = finished
    utterance.onerror = finished
    pendingSpeechRef.current += 1
    window.speechSynthesis.speak(utterance)
  }

  function queueStreamedSpeech(delta) {
    if (!voiceConversationRef.current) return
    const text = speechBufferRef.current + delta
    const boundary = /[.!?。！？]+(?=\s|$)/g
    let start = 0
    while (boundary.exec(text) !== null) {
      enqueueSpeech(text.slice(start, boundary.lastIndex))
      start = boundary.lastIndex
    }
    speechBufferRef.current = text.slice(start)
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
    speechBufferRef.current = ''
    voiceResponseDoneRef.current = false
    updateMessages([...previousMessages, userMessage, { role: 'assistant', content: '' }])
    try {
      const completion = await streamAssistantResponse({
        conversationId: activeConversationId,
        content,
        interviewContext,
        responseLanguage,
        onDelta: (delta) => {
          generatedText += delta
          updateMessages([
            ...previousMessages,
            userMessage,
            { role: 'assistant', content: generatedText },
          ])
          queueStreamedSpeech(delta)
        },
      })
      updateMessages([
        ...previousMessages,
        userMessage,
        { role: 'assistant', content: generatedText },
      ])
      if (voiceConversationRef.current) {
        enqueueSpeech(speechBufferRef.current)
        speechBufferRef.current = ''
        voiceResponseDoneRef.current = true
        resumeListeningAfterSpeech()
      }
      setInput('')
      setConversations((current) => current.map((item) => (
        String(item._id) === activeConversationId
          ? { ...item, title: completion.title, updatedAt: completion.updatedAt }
          : item
      )))
    } catch (reason) {
      updateMessages(previousMessages)
      speechBufferRef.current = ''
      voiceResponseDoneRef.current = false
      pendingSpeechRef.current = 0
      window.speechSynthesis?.cancel()
      setVoiceConversation(false)
      setError(reason.message || 'The assistant could not complete your request.')
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  function sendMessage(event) {
    event.preventDefault()
    void submitMessage(input)
  }

  function startListening() {
    const SpeechRecognition = speechRecognitionConstructor()
    if (!SpeechRecognition) {
      setVoiceMessage('Speech recognition is not supported in this browser. You can type your question instead.')
      return
    }
    recognitionRef.current?.stop()
    const recognition = new SpeechRecognition()
    let submitted = false
    recognition.lang = language
    recognition.interimResults = true
    recognition.continuous = false
    recognition.onresult = (event) => {
      const results = Array.from(event.results)
      const transcript = results.map((result) => result[0]?.transcript || '').join('')
      setInput(transcript)
      const finalTranscript = results
        .filter((result) => result.isFinal)
        .map((result) => result[0]?.transcript || '')
        .join(' ')
        .trim()
      if (finalTranscript && !submitted) {
        submitted = true
        recognition.stop()
        setListening(false)
        void submitMessage(finalTranscript)
      }
    }
    recognition.onerror = (event) => {
      setListening(false)
      setVoiceConversation(false)
      setVoiceMessage(
        event.error === 'not-allowed'
          ? 'Microphone access was denied. Allow microphone access or type your question.'
          : `Speech recognition failed (${event.error}). You can type your question instead.`,
      )
    }
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null
      setListening(false)
      if (!submitted && voiceConversationRef.current) {
        setVoiceConversation(false)
        setVoiceMessage('No speech was recognized. Try again or type your question.')
      }
    }
    recognitionRef.current = recognition
    setListening(true)
    setVoiceMessage('Listening for your question. It will be sent automatically when you finish speaking.')
    try {
      recognition.start()
    } catch {
      setVoiceMessage('Unable to start speech recognition. You can type your question instead.')
      recognitionRef.current = null
      setListening(false)
      setVoiceConversation(false)
    }
  }

  function stopVoiceConversation() {
    setVoiceConversation(false)
    recognitionRef.current?.stop()
    setListening(false)
    window.speechSynthesis?.cancel()
    pendingSpeechRef.current = 0
    speechBufferRef.current = ''
    voiceResponseDoneRef.current = false
    setVoiceMessage('Voice conversation stopped.')
  }

  function startVoiceConversation() {
    if (!speechRecognitionConstructor()) {
      setVoiceMessage('Speech recognition is not supported in this browser. You can type your question instead.')
      return
    }
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setVoiceMessage('Spoken AI responses are not supported in this browser. You can use text chat instead.')
      return
    }
    setVoiceMessage('')
    setVoiceConversation(true)
    startListening()
  }

  function toggleListening() {
    if (voiceConversationRef.current) {
      stopVoiceConversation()
      return
    }
    startVoiceConversation()
  }

  function speak(content) {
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
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-700">Local AI tutor</p>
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
          {aiServiceAvailable === false && (
            <p role="alert" className="m-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950 sm:mx-6">
              The backend is reachable, but the local AI service is offline. Start the AI service and enable an installed language model before expecting real answers.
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
            {sending && <p role="status" className="text-sm font-medium text-slate-600">Generating with the configured local AI model…</p>}
          </div>

          {error && <p role="alert" className="mx-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 sm:mx-6">{error}</p>}
          {voiceMessage && <p role="status" className="mx-4 mt-2 text-sm text-slate-600 sm:mx-6">{voiceMessage}</p>}
          <form onSubmit={sendMessage} className="border-t border-slate-200 p-4 sm:p-5">
            {interviewContext && (
              <p className="mb-3 rounded-lg bg-teal-50 p-3 text-xs leading-5 text-teal-900">
                Interview helper context is active. The assistant can explain this question but will not submit or evaluate your answer.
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
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleListening}
                  aria-label={voiceConversationActive ? 'Stop voice conversation' : 'Start voice conversation'}
                  aria-pressed={voiceConversationActive}
                  className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
                >
                  {voiceConversationActive ? 'Stop voice conversation' : 'Start voice conversation'}
                </button>
                <label className="text-sm text-slate-600">
                  <span className="sr-only">Speech input and voice language</span>
                  <select value={language} onChange={(event) => setLanguage(event.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-2">
                    <option value="en-US">English</option>
                    <option value="te-IN">తెలుగు</option>
                  </select>
                </label>
                <label className="text-sm text-slate-600">
                  <span className="sr-only">Response language</span>
                  <select
                    aria-label="Response language"
                    value={responseLanguage}
                    onChange={(event) => setResponseLanguage(event.target.value)}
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
              <p role="status" className="mt-3 text-sm text-teal-700">
                Live voice conversation is on. Speak your question; the assistant will answer aloud and listen again.
                {listening ? ' Listening now.' : sending ? ' The assistant is answering.' : ''}
              </p>
            )}
          </form>
        </section>
      </div>
    </main>
  )
}
