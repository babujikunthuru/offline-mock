import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../api/axiosClient'
import { AuthProvider, useAuth } from './AuthContext'

vi.mock('../api/axiosClient', () => ({
  AUTH_TOKEN_KEY: 'talkready-token',
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

function AuthStatus() {
  const { user, loading, login, register } = useAuth()
  return (
    <div>
      <p>{loading ? 'Loading session' : user?.role || 'Signed out'}</p>
      <button type="button" onClick={() => login({ email: 'student@example.test', password: 'pass' })}>Sign in</button>
      <button type="button" onClick={() => register({ name: 'Student', email: 'student@example.test', password: 'pass' })}>Register</button>
    </div>
  )
}

function renderAuth() {
  return render(<AuthProvider><AuthStatus /></AuthProvider>)
}

describe('AuthProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('refreshes an existing session on mount', async () => {
    localStorage.setItem('talkready-token', 'saved-token')
    axiosClient.get.mockResolvedValue({ id: 'student-1', role: 'student' })
    renderAuth()

    expect(await screen.findByText('student')).toBeInTheDocument()
    expect(axiosClient.get).toHaveBeenCalledWith('/auth/me')
  })

  it('persists login credentials response in the auth state', async () => {
    axiosClient.post.mockResolvedValue({
      token: 'new-token',
      user: { id: 'student-1', name: 'Student', role: 'student' },
    })
    renderAuth()

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('student')).toBeInTheDocument()
    expect(localStorage.getItem('talkready-token')).toBe('new-token')
  })

  it('signs in after registration when the register response has no token', async () => {
    axiosClient.post
      .mockResolvedValueOnce({ user: { id: 'student-1', role: 'student' } })
      .mockResolvedValueOnce({
        token: 'registered-token',
        user: { id: 'student-1', name: 'Student', role: 'student' },
      })
    renderAuth()

    fireEvent.click(screen.getByRole('button', { name: 'Register' }))
    expect(await screen.findByText('student')).toBeInTheDocument()
    expect(axiosClient.post).toHaveBeenNthCalledWith(2, '/auth/login', {
      email: 'student@example.test',
      password: 'pass',
    })
    expect(localStorage.getItem('talkready-token')).toBe('registered-token')
  })
})
