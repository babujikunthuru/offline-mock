import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient'
import SkillDrills from './SkillDrills'

vi.mock('../../api/axiosClient', () => ({ default: { post: vi.fn() } }))

describe('SkillDrills', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    axiosClient.post.mockResolvedValue({
      score: 100,
      passed: true,
      feedback: 'You met the target.',
    })
  })

  it('requires measured duration instead of submitting a preset value', async () => {
    render(<SkillDrills />)
    fireEvent.change(screen.getByLabelText('Your response'), {
      target: { value: 'A clear answer with enough detail.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Score drill' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid duration in seconds.')
    expect(axiosClient.post).not.toHaveBeenCalled()
  })

  it('submits the entered duration and shows the server result', async () => {
    render(<SkillDrills />)
    fireEvent.change(screen.getByLabelText('Your response'), {
      target: { value: 'I would explain the process and give a clear example for the interviewer.' },
    })
    fireEvent.change(screen.getByLabelText('Duration (seconds)'), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Score drill' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Score: 100%')
    expect(axiosClient.post).toHaveBeenCalledWith('/drills/score', {
      drillType: 'thirty_second',
      transcript: 'I would explain the process and give a clear example for the interviewer.',
      durationSec: 30,
    })
  })

  it('surfaces scoring service errors', async () => {
    axiosClient.post.mockRejectedValue(new Error('Scoring service unavailable'))
    render(<SkillDrills />)
    fireEvent.change(screen.getByLabelText('Your response'), {
      target: { value: 'A considered response.' },
    })
    fireEvent.change(screen.getByLabelText('Duration (seconds)'), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Score drill' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Scoring service unavailable')
  })
})
