import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ToastProvider, useToast } from './ToastContext'

function ToastTrigger() {
  const { toast } = useToast()
  return (
    <button type="button" onClick={() => toast('Saved successfully', { type: 'success', duration: 0 })}>
      Save
    </button>
  )
}

describe('ToastProvider', () => {
  it('announces a toast and dismisses it on request', () => {
    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('status')).toHaveTextContent('Saved successfully')

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByText('Saved successfully')).not.toBeInTheDocument()
  })
})
