import { act, render, screen } from '@testing-library/react'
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
    })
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
      })
    })

    expect(screen.getByRole('alert')).toHaveTextContent('Return to that session')
    expect(screen.getByRole('link', { name: 'View practice history' })).toHaveAttribute('href', '/student/history')
    expect(screen.queryByText('Preparing your question…')).not.toBeInTheDocument()
  })
})
