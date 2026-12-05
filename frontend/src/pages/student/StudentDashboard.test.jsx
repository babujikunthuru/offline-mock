import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient'
import { cacheData, getCachedData } from '../../utils/indexedDb'
import StudentDashboard from './StudentDashboard'

vi.mock('../../api/axiosClient', () => ({ default: { get: vi.fn() } }))
vi.mock('../../context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: { name: 'Asha Raman' } }),
}))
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
          longestStreakDays: 5,
          totalSessions: 1,
          questionsAttempted: 4,
          overallScore: 70,
          lastPracticeAt: '2026-12-05T12:00:00.000Z',
          subjectStats: [{ noteSetId: 'dbms-1', subject: 'DBMS', completedSessions: 1, averageScore: 70 }],
          weakTopics: [{ topic: 'Indexes', avgScore: 42, attempts: 2 }],
          recommendedTopics: [{ topic: 'Indexes', avgScore: 42, attempts: 2 }],
          recentSessions: [{
            id: 'session-1',
            noteSetTitle: 'DBMS',
            totalScore: 70,
            endedAt: '2026-12-05T12:00:00.000Z',
            durationSec: 1800,
            questionCount: 5,
          }],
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

    expect(await screen.findByRole('heading', { name: 'Welcome back, Asha' })).toBeInTheDocument()
    const dbms = await screen.findByRole('link', { name: /DBMS 5 topics · 12 questions/ })
    expect(dbms).toHaveAttribute('href', '/student/setup?noteSetId=dbms-1')
    expect(screen.getByRole('link', { name: 'Practice this' })).toHaveAttribute('href', '/student/setup?topic=Indexes')
    const recentSession = screen.getByRole('link', { name: /DBMS.*70% · 5 questions/ })
    expect(recentSession).toHaveAttribute('href', '/student/report/session-1')
    expect(recentSession).toHaveTextContent(/30m 0s/)
    expect(screen.getByRole('link', { name: /Use My Notes/ })).toHaveAttribute('href', '/student/notes')
    expect(screen.getByRole('link', { name: 'Communication drills' })).toHaveAttribute('href', '/student/drills')
    expect(screen.getByText('3 days')).toBeInTheDocument()
    expect(screen.getByText('5 days')).toBeInTheDocument()
    expect(screen.getByText('Questions attempted')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Practice Indexes/ })).toHaveTextContent(/42\s*%\s*average/)
  })

  it('shows a dashboard error rather than substituting fake empty statistics', async () => {
    axiosClient.get.mockRejectedValue(new Error('Database unavailable'))
    render(<MemoryRouter><StudentDashboard /></MemoryRouter>)

    expect(await screen.findByRole('alert')).toHaveTextContent('Database unavailable')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.queryByText('0 days')).not.toBeInTheDocument()
  })

  it('shows an honest first-session state when the server has no practice history', async () => {
    axiosClient.get.mockImplementation((path) => Promise.resolve(
      path === '/progress/me'
        ? { streakDays: 0, longestStreakDays: 0, totalSessions: 0, questionsAttempted: 0, objectiveAnswers: null }
        : { noteSets: [] },
    ))
    render(<MemoryRouter><StudentDashboard /></MemoryRouter>)

    expect(await screen.findByText(/Build your starting point/)).toBeInTheDocument()
    expect(screen.getByText('Not tracked')).toBeInTheDocument()
    expect(screen.getByText(/Interview answers are rubric-scored, not binary/)).toBeInTheDocument()
    expect(screen.getByText(/No completed sessions yet/)).toBeInTheDocument()
  })
})
