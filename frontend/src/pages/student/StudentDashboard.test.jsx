import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient'
import { cacheData, getCachedData } from '../../utils/indexedDb'
import StudentDashboard from './StudentDashboard'

vi.mock('../../api/axiosClient', () => ({ default: { get: vi.fn() } }))
vi.mock('../../utils/indexedDb', () => ({
  cacheData: vi.fn(),
  getCachedData: vi.fn(),
}))

describe('StudentDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    cacheData.mockResolvedValue(undefined)
    getCachedData.mockResolvedValue(null)
    axiosClient.get.mockImplementation((path) => {
      if (path === '/progress/me') {
        return Promise.resolve({
          streakDays: 3,
          practicedToday: true,
          weakTopics: [{ topic: 'Indexes', avgScore: 42 }],
          recentSessions: [{ id: 'session-1', noteSetTitle: 'DBMS', totalScore: 70 }],
        })
      }
      return Promise.resolve({
        noteSets: [
          { id: 'dbms-1', title: 'DBMS', source: 'prebuilt', topicCount: 5, questionCount: 12 },
          { id: 'own-1', title: 'My notes', source: 'user' },
        ],
      })
    })
  })

  it('links prebuilt packs to setup, weak topics to practice, and recent sessions to reports', async () => {
    render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><StudentDashboard /></MemoryRouter>)

    const dbms = await screen.findByRole('link', { name: /DBMS 5 topics · 12 questions/ })
    expect(dbms).toHaveAttribute('href', '/student/setup?noteSetId=dbms-1')
    expect(screen.getByRole('link', { name: 'Practice this' })).toHaveAttribute('href', '/student/setup?topic=Indexes')
    expect(screen.getByRole('link', { name: /DBMS Score: 70/ })).toHaveAttribute('href', '/student/report/session-1')
    expect(screen.getByRole('link', { name: /Use My Notes/ })).toHaveAttribute('href', '/student/notes')
    expect(screen.getByRole('link', { name: 'Communication drills' })).toHaveAttribute('href', '/student/drills')
    expect(screen.getByText('3 days')).toBeInTheDocument()
  })
})
