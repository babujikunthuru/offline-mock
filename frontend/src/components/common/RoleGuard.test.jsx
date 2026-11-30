import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../../context/AuthContext'
import RoleGuard from './RoleGuard'

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }))

function renderGuard(requiredRole) {
  return render(
    <MemoryRouter initialEntries={['/protected']}>
      <Routes>
        <Route
          path="/protected"
          element={<RoleGuard role={requiredRole}><p>Protected content</p></RoleGuard>}
        />
        <Route path="/login" element={<p>Sign-in page</p>} />
        <Route path="/student/dashboard" element={<p>Student home</p>} />
        <Route path="/admin/dashboard" element={<p>Admin home</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('RoleGuard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders children for the verified role', () => {
    useAuth.mockReturnValue({ loading: false, token: 'test-token', user: { role: 'student' } })
    renderGuard('student')
    expect(screen.getByText('Protected content')).toBeInTheDocument()
  })

  it('redirects a mismatched role to that role’s home', () => {
    useAuth.mockReturnValue({ loading: false, token: 'test-token', user: { role: 'admin' } })
    renderGuard('student')
    expect(screen.getByText('Admin home')).toBeInTheDocument()
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument()
  })

  it('redirects unauthenticated visitors to sign in', () => {
    useAuth.mockReturnValue({ loading: false, token: null, user: null })
    renderGuard('student')
    expect(screen.getByText('Sign-in page')).toBeInTheDocument()
  })

  it('waits for session refresh before rendering protected content', () => {
    useAuth.mockReturnValue({ loading: true, token: null, user: null })
    renderGuard('student')
    expect(screen.getByRole('status')).toHaveTextContent('Verifying access')
  })
})
