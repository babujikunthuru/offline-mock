import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient'
import PracticeHistory from './PracticeHistory'

vi.mock('../../api/axiosClient', () => ({ default: { get: vi.fn() } }))

function renderHistory() {
  return render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><PracticeHistory /></MemoryRouter>)
}

describe('PracticeHistory', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows saved sessions, calculated score, and report links', async () => {
    axiosClient.get.mockResolvedValue([
      {
        id: 'session-1',
        noteSetTitle: 'DBMS',
        status: 'completed',
        totalScore: 80,
        mode: 'text',
        style: 'Standard',
        startedAt: '2026-12-05T10:00:00.000Z',
        endedAt: '2026-12-05T10:25:00.000Z',
      },
      {
        id: 'session-2',
        noteSetTitle: 'Java',
        status: 'active',
        totalScore: null,
        startedAt: '2026-12-04T10:00:00.000Z',
      },
    ])
    renderHistory()

    expect(await screen.findByText('Average completed score')).toBeInTheDocument()
    expect(screen.getAllByText('80%')).toHaveLength(2)
    expect(screen.getByText(/25 min/)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /View report/ })[0]).toHaveAttribute(
      'href',
      '/student/report/session-1',
    )
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('filters actual sessions by subject and status', async () => {
    axiosClient.get.mockResolvedValue([
      { id: 'dbms', noteSetTitle: 'DBMS', status: 'completed', totalScore: 70 },
      { id: 'java', noteSetTitle: 'Java', status: 'active' },
    ])
    renderHistory()

    const results = await screen.findByRole('list', { name: 'Session results' })
    expect(await within(results).findByText('DBMS')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Filter by subject'), { target: { value: 'Java' } })
    fireEvent.change(screen.getByLabelText('Filter by session status'), { target: { value: 'active' } })

    expect(within(results).getByText('Java')).toBeInTheDocument()
    expect(within(results).queryByText('DBMS')).not.toBeInTheDocument()
  })

  it('shows an honest empty state and retries a failed request', async () => {
    axiosClient.get.mockRejectedValueOnce(new Error('History unavailable')).mockResolvedValueOnce([])
    renderHistory()

    expect(await screen.findByRole('alert')).toHaveTextContent('History unavailable')
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading history' }))
    expect(await screen.findByText('No sessions saved yet')).toBeInTheDocument()
    expect(axiosClient.get).toHaveBeenCalledTimes(2)
  })
})
