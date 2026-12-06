import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../../context/AuthContext'
import Login from './Login'
import Register from './Register'

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }))

let login
let register

function renderAt(path, page) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={page} />
        <Route path="/student/dashboard" element={<p>Student dashboard</p>} />
        <Route path="/admin/dashboard" element={<p>Admin dashboard</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('login and registration forms', () => {
  beforeEach(() => {
    login = vi.fn()
    register = vi.fn()
    useAuth.mockReturnValue({ login, register })
  })

  it('shows field errors and does not call the API for invalid registration input', async () => {
    renderAt('/register', <Register />)
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Enter your name.')).toBeInTheDocument()
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
    expect(register).not.toHaveBeenCalled()
  })

  it('rejects a malformed email and password shorter than eight characters before login', async () => {
    renderAt('/login', <Login />)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'not-an-email' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'short' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
    expect(screen.getByText('Password must be at least 8 characters.')).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()
  })

  it('shows the required credential error for an unauthorized login', async () => {
    login.mockRejectedValue(Object.assign(new Error('Unauthorized'), { status: 401 }))
    renderAt('/login', <Login />)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'student@example.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password')
  })

  it('explains how to restore the API connection when login gets a gateway error', async () => {
    login.mockRejectedValue(Object.assign(new Error('Bad Gateway'), { status: 502 }))
    renderAt('/login', <Login />)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'student@example.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to reach the Offline Ai API. Start the backend on port 5000 and check VITE_API_URL or VITE_API_PROXY_TARGET.',
    )
  })

  it('redirects an admin login to the admin dashboard', async () => {
    login.mockResolvedValue({ role: 'admin' })
    renderAt('/login', <Login />)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'admin@example.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Admin dashboard')).toBeInTheDocument()
  })

  it('registers without a role selector and redirects the new student', async () => {
    register.mockResolvedValue({ role: 'student' })
    renderAt('/register', <Register />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New Student' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@example.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })

    expect(screen.queryByLabelText(/role/i)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Student dashboard')).toBeInTheDocument()
    expect(register).toHaveBeenCalledWith({
      name: 'New Student',
      email: 'new@example.test',
      password: 'password123',
    })
  })

  it('toggles password visibility accessibly', async () => {
    renderAt('/login', <Login />)
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    await waitFor(() => expect(input).toHaveAttribute('type', 'text'))
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true')
  })
})
