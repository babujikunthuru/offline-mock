import { act, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LiveInterview from './LiveInterview'
import { AUTH_TOKEN_KEY } from '../../api/axiosClient'

const socketMock = vi.hoisted(() => {
  const handlers = new Map()
  return {
    handlers,
    emit: vi.fn(),
    on: vi.fn((event, handler) => handlers.set(event, handler)),
    off: vi.fn((event) => handlers.delete(event)),
  }
})

vi.mock('../../api/socketClient', () => ({
  connectSocket: vi.fn(() => socketMock),
}))

describe('LiveInterview', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem(AUTH_TOKEN_KEY, 'student-token')
    localStorage.setItem('talkready-interview-setup', JSON.stringify({
      noteSetId: 'notes-1',
      style: 'Standard',
      questionCount: 5,
      mode: 'text',
    }))
    socketMock.handlers.clear()
    socketMock.emit.mockClear()
    socketMock.on.mockClear()
    socketMock.off.mockClear()
  })

  it('starts only once when effects are replayed in StrictMode', () => {
    render(
      <StrictMode>
        <MemoryRouter>
          <LiveInterview />
        </MemoryRouter>
      </StrictMode>,
    )

    expect(socketMock.emit).toHaveBeenCalledTimes(1)
    expect(socketMock.emit).toHaveBeenCalledWith('interview:start', {
      noteSetId: 'notes-1',
      style: 'Standard',
      questionCount: 5,
      mode: 'text',
    }, expect.any(Function))
  })

  it('blocks interview controls and links to history for an active-session conflict', () => {
    render(
      <MemoryRouter>
        <LiveInterview />
      </MemoryRouter>,
    )

    act(() => {
      socketMock.handlers.get('interview:error')({
        code: 'SESSION_ACTIVE',
        message: 'This student already has an active interview.',
        sessionId: 'session-123',
      })
    })

    expect(screen.getByRole('alert')).toHaveTextContent('Resume that interview')
    expect(screen.getByRole('link', { name: 'Resume active interview' }))
      .toHaveAttribute('href', '/student/interview?sessionId=session-123')
    expect(screen.getByRole('link', { name: 'View practice history' })).toHaveAttribute('href', '/student/history')
    expect(screen.queryByText('Preparing your question…')).not.toBeInTheDocument()
  })

  it('resumes the saved session instead of starting another interview', () => {
    localStorage.setItem('talkready-active-interview-session', 'session-456')

    render(
      <MemoryRouter>
        <LiveInterview />
      </MemoryRouter>,
    )

    expect(socketMock.emit).toHaveBeenCalledWith('interview:start', {
      sessionId: 'session-456',
    }, expect.any(Function))
  })

  it('stores the session id from the start acknowledgement immediately', () => {
    render(
      <MemoryRouter>
        <LiveInterview />
      </MemoryRouter>,
    )

    act(() => {
      socketMock.emit.mock.calls[0][2]({ sessionId: 'session-ack' })
    })

    expect(localStorage.getItem('talkready-active-interview-session')).toBe('session-ack')
  })

  it('stores the active session id and reflects a paused server state', () => {
    render(
      <MemoryRouter>
        <LiveInterview />
      </MemoryRouter>,
    )

    act(() => {
      socketMock.handlers.get('interview:state')({
        state: 'PAUSED',
        sessionId: 'session-123',
        questionIndex: 1,
        totalQuestions: 5,
      })
    })

    expect(localStorage.getItem('talkready-active-interview-session')).toBe('session-123')
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument()
  })

  it('speaks interviewer prompts and submits live browser speech as the answer', () => {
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
    const speechSynthesis = { speak: vi.fn(), cancel: vi.fn() }
    vi.stubGlobal('SpeechRecognition', FakeRecognition)
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    vi.stubGlobal('speechSynthesis', speechSynthesis)
    localStorage.setItem('talkready-interview-setup', JSON.stringify({
      noteSetId: 'notes-1',
      style: 'Standard',
      questionCount: 5,
      mode: 'voice',
    }))

    render(
      <MemoryRouter>
        <LiveInterview />
      </MemoryRouter>,
    )
    act(() => socketMock.handlers.get('interview:state')({
      state: 'ASK',
      text: 'Describe a closure.',
      questionIndex: 1,
      totalQuestions: 5,
    }))
    expect(speechSynthesis.speak.mock.calls[0][0].text).toBe('Describe a closure.')
    act(() => speechSynthesis.speak.mock.calls[0][0].onend())
    expect(socketMock.emit).toHaveBeenCalledWith('interview:tts_done', { state: 'ASK' })

    act(() => socketMock.handlers.get('interview:state')({
      state: 'LISTEN',
      questionIndex: 1,
      totalQuestions: 5,
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Start speaking' }))
    const recognition = FakeRecognition.instances[0]
    act(() => recognition.onresult({
      resultIndex: 0,
      results: [{ 0: { transcript: 'A closure captures variables.' }, isFinal: true }],
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Stop and submit answer' }))

    expect(socketMock.emit).toHaveBeenCalledWith(
      'interview:answer_text',
      { transcript: 'A closure captures variables.' },
    )
    vi.unstubAllGlobals()
  })
})
