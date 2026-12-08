import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient'
import AIAssistant from './AIAssistant'

vi.mock('../../api/axiosClient', () => ({
  AUTH_TOKEN_KEY: 'talkready-token',
  default: {
    defaults: { baseURL: '/api' },
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}))

const conversation = { _id: 'chat-1', title: 'New chat', messages: [] }

function renderAssistant(path = '/student/assistant', state = null) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <AIAssistant />
    </MemoryRouter>,
  )
}

function streamResponse(frames) {
  const pending = [...frames]
  return {
    ok: true,
    body: {
      getReader: () => ({
        read: async () => {
          if (!pending.length) return { value: undefined, done: true }
          return { value: new TextEncoder().encode(pending.shift()), done: false }
        },
        releaseLock: vi.fn(),
      }),
    },
  }
}

describe('AIAssistant', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    localStorage.setItem('talkready-token', 'token')
    axiosClient.get.mockImplementation((path) => (
      path === '/assistant/conversations'
        ? Promise.resolve([conversation])
        : path === '/health'
          ? Promise.resolve({ aiBridge: true })
          : Promise.resolve(conversation)
    ))
    axiosClient.post.mockResolvedValue(conversation)
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('explains when the backend is up but the AI service is offline', async () => {
    axiosClient.get.mockImplementation((path) => (
      path === '/health'
        ? Promise.resolve({ aiBridge: false })
        : Promise.resolve(path === '/assistant/conversations' ? [conversation] : conversation)
    ))
    renderAssistant()

    expect(await screen.findByText(/Local interview speech tools are offline/)).toBeInTheDocument()
  })

  it('sends a real streamed request with the current interview context', async () => {
    vi.mocked(fetch).mockResolvedValue(streamResponse([
      'event: delta\ndata: {"text":"A closure"}\n\n',
      'event: complete\ndata: {"title":"Explain closures","updatedAt":"2026-01-01"}\n\n',
    ]))
    renderAssistant('/student/assistant', { interviewContext: 'What is a closure?' })

    fireEvent.change(await screen.findByLabelText('Ask the AI Assistant'), {
      target: { value: 'Explain closures' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Response language' }), {
      target: { value: 'te' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send to AI' }))

    expect(await screen.findByText('A closure')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/assistant/conversations/chat-1/messages',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          content: 'Explain closures',
          interviewContext: 'What is a closure?',
          responseLanguage: 'te',
        }),
      }),
    )
    expect(await screen.findByText('Explain closures', { selector: 'button' })).toBeInTheDocument()
  })

  it('displays an explicit unavailable error and preserves the user prompt', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({
        error: { code: 'AI_UNAVAILABLE', message: 'Local model is unavailable.' },
      }),
    })
    renderAssistant()

    const input = await screen.findByLabelText('Ask the AI Assistant')
    fireEvent.change(input, { target: { value: 'Help me debug this.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send to AI' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Local model is unavailable.')
    await waitFor(() => expect(input).toHaveValue('Help me debug this.'))
  })

  it('waits for a complete utterance, speaks the full answer, and listens again', async () => {
    class FakeRecognition {
      static instances = []

      constructor() {
        FakeRecognition.instances.push(this)
      }

      start() {}

      stop() {
        this.onend?.()
      }
    }
    class FakeUtterance {
      constructor(text) {
        this.text = text
      }
    }
    const speechSynthesis = {
      speak: vi.fn(),
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
    }
    vi.stubGlobal('SpeechRecognition', FakeRecognition)
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    vi.stubGlobal('speechSynthesis', speechSynthesis)
    vi.mocked(fetch).mockResolvedValue(streamResponse([
      'event: delta\ndata: {"text":"నమస్తే. "}\n\n',
      'event: delta\ndata: {"text":"మీకు ఎలా సహాయపడగలను?"}\n\n',
      'event: complete\ndata: {"title":"తెలుగు ప్రశ్న","updatedAt":"2026-01-01"}\n\n',
    ]))
    renderAssistant()

    fireEvent.click(await screen.findByRole('button', { name: 'Start voice conversation' }))
    await waitFor(() => expect(FakeRecognition.instances).toHaveLength(1))
    const recognition = FakeRecognition.instances[0]
    expect(recognition.continuous).toBe(true)
    vi.useFakeTimers()
    act(() => {
      recognition.onresult({
        results: [{ 0: { transcript: 'How do I explain' }, isFinal: true }],
      })
    })
    expect(fetch).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(900))
    act(() => {
      recognition.onresult({
        results: [
          { 0: { transcript: 'How do I explain' }, isFinal: true },
          { 0: { transcript: 'closures clearly in a JavaScript interview with a practical example?' }, isFinal: true },
        ],
      })
    })
    expect(fetch).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1799))
    expect(fetch).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    vi.useRealTimers()

    expect(await screen.findByText('నమస్తే. మీకు ఎలా సహాయపడగలను?')).toBeInTheDocument()
    expect(await screen.findByText(
      'How do I explain closures clearly in a JavaScript interview with a practical example?',
    )).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/assistant/conversations/chat-1/messages',
      expect.objectContaining({
        body: JSON.stringify({
          content: 'How do I explain closures clearly in a JavaScript interview with a practical example?',
          interviewContext: '',
          responseLanguage: 'auto',
        }),
      }),
    )
    expect(speechSynthesis.speak).toHaveBeenCalledTimes(2)
    expect(speechSynthesis.speak.mock.calls.map(([utterance]) => utterance.text)).toEqual([
      'నమస్తే.',
      'మీకు ఎలా సహాయపడగలను?',
    ])
    expect(speechSynthesis.speak.mock.calls.every(([utterance]) => utterance.lang === 'te-IN')).toBe(true)

    act(() => speechSynthesis.speak.mock.calls.forEach(([utterance]) => utterance.onend()))
    await waitFor(() => expect(FakeRecognition.instances).toHaveLength(2))
    expect(screen.getByText(/Speech fallback/)).toHaveTextContent('Listening for your question.')
  })

  it('stops the voice session and explains microphone permission denial', async () => {
    class FakeRecognition {
      static instances = []

      constructor() {
        FakeRecognition.instances.push(this)
      }

      start() {}

      stop() {
        this.onend?.()
      }
    }
    vi.stubGlobal('SpeechRecognition', FakeRecognition)
    renderAssistant()

    fireEvent.click(await screen.findByRole('button', { name: 'Start voice conversation' }))
    await waitFor(() => expect(FakeRecognition.instances).toHaveLength(1))
    act(() => FakeRecognition.instances[0].onerror({ error: 'not-allowed' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Microphone access was denied.')
    expect(screen.getByRole('button', { name: 'Start voice conversation' })).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('handles ten consecutive questions without another microphone click', async () => {
    class FakeRecognition {
      static instances = []

      constructor() {
        FakeRecognition.instances.push(this)
      }

      start() {}

      stop() {
        this.onend?.()
      }
    }
    class FakeUtterance {
      constructor(text) {
        this.text = text
      }
    }
    const speechSynthesis = {
      speak: vi.fn(),
      cancel: vi.fn(),
    }
    vi.stubGlobal('SpeechRecognition', FakeRecognition)
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    vi.stubGlobal('speechSynthesis', speechSynthesis)
    vi.mocked(fetch).mockImplementation(async (_url, options) => {
      const { content } = JSON.parse(options.body)
      return streamResponse([
        `event: delta\ndata: ${JSON.stringify({ text: `Answer to ${content}.` })}\n\n`,
        'event: complete\ndata: {"title":"Voice chat","updatedAt":"2026-01-01"}\n\n',
      ])
    })
    renderAssistant()

    fireEvent.click(await screen.findByRole('button', { name: 'Start voice conversation' }))
    await waitFor(() => expect(FakeRecognition.instances).toHaveLength(1))
    for (let index = 1; index <= 10; index += 1) {
      const recognition = FakeRecognition.instances[index - 1]
      vi.useFakeTimers()
      act(() => {
        recognition.onresult({
          results: [{ 0: { transcript: `Question ${index}` }, isFinal: true }],
        })
      })
      act(() => vi.advanceTimersByTime(1800))
      vi.useRealTimers()

      await waitFor(() => expect(fetch).toHaveBeenCalledTimes(index))
      expect(await screen.findByText(`Answer to Question ${index}.`)).toBeInTheDocument()
      act(() => speechSynthesis.speak.mock.calls[index - 1][0].onend())
      await waitFor(() => expect(FakeRecognition.instances).toHaveLength(index + 1))
    }

    expect(screen.getByRole('button', { name: 'Stop voice conversation' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Stop voice conversation' }))
    expect(screen.getByText('Voice conversation stopped.')).toBeInTheDocument()
  })

  it('requires confirmation before clearing the current chat', async () => {
    const clear = vi.fn().mockResolvedValue({ ...conversation, messages: [] })
    axiosClient.delete.mockImplementation(clear)
    const savedConversation = {
      ...conversation,
      messages: [{ role: 'user', content: 'A saved question' }],
    }
    axiosClient.get.mockImplementation((path) => (
      path === '/assistant/conversations'
        ? Promise.resolve([savedConversation])
        : path === '/health'
          ? Promise.resolve({ aiBridge: true })
          : Promise.resolve(savedConversation)
    ))
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(false))
    renderAssistant()

    fireEvent.click(await screen.findByRole('button', { name: 'Clear chat' }))
    expect(window.confirm).toHaveBeenCalledWith('Clear all messages in this chat? This cannot be undone.')
    expect(clear).not.toHaveBeenCalled()
  })
})
