import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient'
import ForgotPassword from './ForgotPassword'
import Login from './Login'
import ResetPassword from './ResetPassword'

vi.mock('../../api/axiosClient', () => ({ default: { post: vi.fn() } }))
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ login: vi.fn(), register: vi.fn() }),
}))

function renderAt(path, page) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={page} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('password recovery pages', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the forgot-password link on the sign-in page', () => {
    renderAt('/login', <ForgotPassword />)
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password',
    )
  })

  it('requests a reset link and shows the privacy-preserving confirmation', async () => {
    axiosClient.post.mockResolvedValue({})
    renderAt('/forgot-password', <ForgotPassword />)
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'student@example.test' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))

    expect(await screen.findByRole('status')).toHaveTextContent(
      'If an account exists for this email, a password reset link has been sent.',
    )
    expect(axiosClient.post).toHaveBeenCalledWith('/auth/forgot-password', {
      email: 'student@example.test',
    })
  })

  it('validates matching passwords before calling the reset endpoint', async () => {
    renderAt('/reset-password?token=ab', <ResetPassword />)
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'long-enough-password' },
    })
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'different-password' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Passwords do not match.')
    expect(axiosClient.post).not.toHaveBeenCalled()
  })

  it('submits the token and confirms a successful password reset', async () => {
    axiosClient.post.mockResolvedValue({})
    renderAt(`/reset-password?token=${'ab'.repeat(32)}`, <ResetPassword />)
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'long-enough-password' },
    })
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'long-enough-password' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }))

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your password has been reset. You can now sign in.',
    )
    expect(axiosClient.post).toHaveBeenCalledWith('/auth/reset-password', {
      token: 'ab'.repeat(32),
      password: 'long-enough-password',
    })
  })
})
