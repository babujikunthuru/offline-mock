import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import Settings from './Settings'

vi.mock('../../api/axiosClient', () => ({ default: { put: vi.fn() } }))
vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('../../context/ThemeContext', () => ({ useTheme: vi.fn() }))

describe('Settings', () => {
  let refresh
  let toggleTheme

  beforeEach(() => {
    vi.clearAllMocks()
    refresh = vi.fn().mockResolvedValue({})
    toggleTheme = vi.fn()
    useAuth.mockReturnValue({
      user: { name: 'Asha Raman', email: 'asha@example.test', role: 'student', ramTier: '3GB' },
      refresh,
    })
    useTheme.mockReturnValue({ theme: 'dark', toggleTheme })
    axiosClient.put.mockResolvedValue({})
  })

  it('persists the selected supported hardware preference and refreshes the account', async () => {
    render(<Settings />)
    fireEvent.change(screen.getByLabelText('Hardware memory tier'), { target: { value: '8GB+' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save preference' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Settings saved.')
    expect(axiosClient.put).toHaveBeenCalledWith('/auth/settings', { ramTier: '8GB+' })
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('surfaces save errors and lets the user toggle the persisted theme', async () => {
    axiosClient.put.mockRejectedValue(new Error('Settings service unavailable'))
    render(<Settings />)
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save preference' }))

    expect(toggleTheme).toHaveBeenCalledOnce()
    expect(await screen.findByRole('alert')).toHaveTextContent('Settings service unavailable')
    expect(screen.getByText('Asha Raman')).toBeInTheDocument()
    expect(screen.getByText('asha@example.test')).toBeInTheDocument()
  })
})
