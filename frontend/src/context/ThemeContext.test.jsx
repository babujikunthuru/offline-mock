import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from './ThemeContext.jsx'
import { THEME_STORAGE_KEY, useTheme } from './ThemeContext.js'

function ThemeControls() {
  const { theme, toggleTheme, persistenceError } = useTheme()
  return (
    <div>
      <p>{theme}</p>
      <button onClick={toggleTheme} type="button">Toggle theme</button>
      {persistenceError && <p role="alert">{persistenceError}</p>}
    </div>
  )
}

describe('ThemeContext', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    delete document.documentElement.dataset.theme
    delete document.documentElement.dataset.themeStorage
    let themeMeta = document.querySelector('meta[name="theme-color"]')
    if (!themeMeta) {
      themeMeta = document.createElement('meta')
      themeMeta.name = 'theme-color'
      document.head.append(themeMeta)
    }
  })

  it('restores a saved theme and applies it to the document', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    render(<ThemeProvider><ThemeControls /></ThemeProvider>)

    expect(screen.getByText('light')).toBeInTheDocument()
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      '#F8FAFC',
    )
  })

  it('persists theme changes between visits', () => {
    render(<ThemeProvider><ThemeControls /></ThemeProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))

    expect(screen.getByText('light')).toBeInTheDocument()
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('reports when browser storage prevents saving a theme change', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage unavailable')
    })
    render(<ThemeProvider><ThemeControls /></ThemeProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))

    expect(screen.getByText('light')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('browser storage is unavailable')
  })
})
