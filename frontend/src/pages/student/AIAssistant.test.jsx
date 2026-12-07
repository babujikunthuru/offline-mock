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
    vi.unstubAllGlobals()
  })

  it('explains when the backend is up but the AI service is offline', async () => {
    axiosClient.get.mockImplementation((path) => (
      path === '/health'
        ? Promise.resolve({ aiBridge: false })
        : Promise.resolve(path === '/assistant/conversations' ? [conversation] : conversation)
    ))
    renderAssistant()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The backend is reachable, but the local AI service is offline.',
    )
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

  it('submits recognized speech, speaks streamed output, and listens again', async () => {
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
      'event: complete\ndata: {"title":"తెలుగు ప్రశ్న","updatedAt":"2026-01-01"}\n\n',
    ]))
    renderAssistant()

    fireEvent.click(await screen.findByRole('button', { name: 'Start voice conversation' }))
    const recognition = FakeRecognition.instances[0]
    act(() => {
      recognition.onresult({
        results: [{ 0: { transcript: 'నాకు JavaScript గురించి చెప్పు' }, isFinal: true }],
      })
    })

    expect(await screen.findByText('నమస్తే.')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/assistant/conversations/chat-1/messages',
      expect.objectContaining({
        body: JSON.stringify({
          content: 'నాకు JavaScript గురించి చెప్పు',
          interviewContext: '',
          responseLanguage: 'auto',
        }),
      }),
    )
    expect(speechSynthesis.speak).toHaveBeenCalledOnce()
    expect(speechSynthesis.speak.mock.calls[0][0].lang).toBe('te-IN')

    act(() => speechSynthesis.speak.mock.calls[0][0].onend())
    await waitFor(() => expect(FakeRecognition.instances).toHaveLength(2))
    expect(screen.getByText(/Live voice conversation is on/)).toHaveTextContent('Listening now.')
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
