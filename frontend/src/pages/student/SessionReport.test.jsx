import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient'
import SessionReport from './SessionReport'

vi.mock('../../api/axiosClient', () => ({ default: { get: vi.fn() } }))

function renderReport() {
  return render(
    <MemoryRouter initialEntries={['/student/report/session-1']}>
      <Routes>
        <Route path="/student/report/:id" element={<SessionReport />} />
        <Route path="/student/dashboard" element={<p>Dashboard</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SessionReport', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows saved question, rubric score, and coaching without claiming correctness', async () => {
    axiosClient.get.mockResolvedValue({
      session: {
        status: 'completed',
        totalScore: 0,
        noteSetId: { title: 'Java Basics' },
        startedAt: '2026-12-05T10:00:00.000Z',
        endedAt: '2026-12-05T10:05:00.000Z',
      },
      answers: [{
        _id: 'answer-1',
        followUpOf: null,
        finalScore: 0,
        questionId: { text: 'What is the JVM?' },
        transcript: 'It runs Java bytecode.',
        coaching: { tips: ['Define the acronym first.'] },
      }],
    })
    renderReport()

    expect(await screen.findByRole('heading', { name: 'What is the JVM?' })).toBeInTheDocument()
    expect(screen.getAllByText('0%')).toHaveLength(2)
    expect(screen.getByText('It runs Java bytecode.')).toBeInTheDocument()
    expect(screen.getByText('Define the acronym first.')).toBeInTheDocument()
    expect(screen.queryByText(/correct answer/i)).not.toBeInTheDocument()
  })

  it('does not replace missing scores with zero', async () => {
    axiosClient.get.mockResolvedValue({
      session: { status: 'completed' },
      answers: [{ _id: 'answer-2', followUpOf: null, questionId: { text: 'Describe a class.' }, transcript: 'A class is a blueprint.' }],
    })
    renderReport()

    expect(await screen.findByText('—')).toBeInTheDocument()
    expect(screen.getByText('Not scored')).toBeInTheDocument()
  })

  it('shows an honest empty state when a session has no saved answers', async () => {
    axiosClient.get.mockResolvedValue({ session: { status: 'completed' }, answers: [] })
    renderReport()

    expect(await screen.findByText('No answer records are available for this session.')).toBeInTheDocument()
  })

  it('offers retry after a report API error', async () => {
    axiosClient.get.mockRejectedValueOnce(new Error('Report unavailable')).mockResolvedValueOnce({
      session: { status: 'completed' },
      answers: [],
    })
    renderReport()

    expect(await screen.findByRole('alert')).toHaveTextContent('Report unavailable')
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading report' }))
    expect(await screen.findByText('No answer records are available for this session.')).toBeInTheDocument()
    expect(axiosClient.get).toHaveBeenCalledTimes(2)
  })
})
