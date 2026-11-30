import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import StateBanner from './StateBanner'

describe('StateBanner', () => {
  it('announces the current interview state and question progress', () => {
    const { container } = render(
      <StateBanner state="LISTEN" questionIndex={3} totalQuestions={10} remainingSec={65} />,
    )

    expect(screen.getByText('Your turn')).toBeInTheDocument()
    expect(screen.getByText('Question 3 of 10')).toBeInTheDocument()
    expect(screen.getByLabelText('Time remaining 1:05')).toBeInTheDocument()
    expect(container.querySelector('[aria-live="polite"]')).toHaveAttribute('aria-atomic', 'true')
  })
})
