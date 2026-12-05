import { useCallback, useMemo, useState } from 'react'
import {
  applyDocumentTheme,
  getInitialPersistenceError,
  getInitialTheme,
  getStorageWarning,
  isTheme,
  ThemeContext,
  THEME_STORAGE_KEY,
} from './ThemeContext.js'

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(getInitialTheme)
  const [persistenceError, setPersistenceError] = useState(getInitialPersistenceError)

  const setTheme = useCallback((nextTheme) => {
    if (!isTheme(nextTheme)) {
      throw new Error('Theme must be either light or dark.')
    }
    applyDocumentTheme(nextTheme)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
      if (typeof document !== 'undefined') {
        delete document.documentElement.dataset.themeStorage
      }
      setPersistenceError('')
    } catch {
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.themeStorage = 'unavailable'
      }
      setPersistenceError(getStorageWarning())
    }
    setThemeState(nextTheme)
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark')
  }, [setTheme, theme])

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme, persistenceError }),
    [theme, setTheme, toggleTheme, persistenceError],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
