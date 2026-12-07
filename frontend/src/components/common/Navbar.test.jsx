import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient.js'
import { useAuth } from '../../context/AuthContext.js'
import Navbar from './Navbar.jsx'

vi.mock('../../api/axiosClient.js', () => ({
  default: { get: vi.fn() },
}))
vi.mock('../../context/AuthContext.js', () => ({
  useAuth: vi.fn(),
}))
vi.mock('../../context/ThemeContext.js', () => ({
  useTheme: () => ({
    theme: 'dark',
    toggleTheme: vi.fn(),
    persistenceError: '',
  }),
}))
vi.mock('../../api/socketClient.js', () => ({
  getSocketStatus: () => 'connected',
  subscribeSocketStatus: (listener) => {
    listener('connected')
    return () => {}
  },
}))

function CurrentPath() {
  const { pathname } = useLocation()
  return <p data-testid="current-path">{pathname}</p>
}

function renderShell(path = '/student/dashboard') {
  return render(
    <MemoryRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      initialEntries={[path]}
    >
      <Navbar>
        <CurrentPath />
      </Navbar>
    </MemoryRouter>,
  )
}

describe('Navbar application shell', () => {
  const logout = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    axiosClient.get.mockResolvedValue({ status: 'ok', aiBridge: true })
    useAuth.mockReturnValue({
      user: { name: 'Alex Rivera', email: 'alex@example.com' },
      role: 'student',
      logout,
    })
  })

  it('renders existing student routes, page context, and connectivity status', async () => {
    renderShell()

    expect(screen.getByRole('link', { name: 'Offline Ai dashboard' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Primary navigation' })).toHaveTextContent(
      'DashboardMy NotesInterview PracticeSkill DrillsPractice HistoryAI AssistantSettings',
    )
    expect(await screen.findByText('Online')).toBeInTheDocument()
    expect(axiosClient.get).toHaveBeenCalledWith('/health', { timeout: 5000 })
  })

  it('does not report overall online status when the AI service is offline', async () => {
    axiosClient.get.mockResolvedValue({ status: 'ok', aiBridge: false })
    renderShell()

    expect(await screen.findByText('AI service offline')).toBeInTheDocument()
  })

  it('opens the mobile navigation and closes it after route selection', () => {
    renderShell()
    const menuButton = screen.getByRole('button', { name: 'Open navigation' })

    fireEvent.click(menuButton)
    expect(menuButton).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(screen.getByRole('link', { name: 'My Notes' }))
    expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByTestId('current-path')).toHaveTextContent('/student/notes')
  })

  it('keeps account settings and logout available in the profile menu', () => {
    renderShell()
    fireEvent.click(screen.getByRole('button', { name: /alex rivera/i }))

    expect(screen.getByRole('menuitem', { name: 'Account settings' })).toHaveAttribute(
      'href',
      '/student/settings',
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))

    expect(logout).toHaveBeenCalledOnce()
    expect(screen.getByTestId('current-path')).toHaveTextContent('/login')
  })
})
