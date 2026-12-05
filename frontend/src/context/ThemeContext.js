import { createContext, useContext } from 'react'

export const THEME_STORAGE_KEY = 'talkready-theme'
export const ThemeContext = createContext(null)

const STORAGE_WARNING =
  'Theme changed for this session, but browser storage is unavailable so it could not be saved.'

export function isTheme(value) {
  return value === 'dark' || value === 'light'
}

export function applyDocumentTheme(theme) {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = theme
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#0B1120' : '#F8FAFC')
}

export function getInitialTheme() {
  let storedTheme
  if (typeof window !== 'undefined') {
    try {
      storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
    } catch {
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.themeStorage = 'unavailable'
      }
    }
  }
  const documentTheme =
    typeof document === 'undefined' ? null : document.documentElement.dataset.theme
  const initialTheme = isTheme(storedTheme)
    ? storedTheme
    : isTheme(documentTheme)
      ? documentTheme
      : 'dark'
  applyDocumentTheme(initialTheme)
  return initialTheme
}

export function getInitialPersistenceError() {
  return typeof document !== 'undefined' &&
    document.documentElement.dataset.themeStorage === 'unavailable'
    ? STORAGE_WARNING
    : ''
}

export function getStorageWarning() {
  return STORAGE_WARNING
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used within a ThemeProvider')
  return context
}
