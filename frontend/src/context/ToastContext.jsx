import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

export const ToastContext = createContext(null)

const TOAST_STYLES = {
  info: 'border-blue-300 bg-blue-50 text-blue-950',
  success: 'border-emerald-300 bg-emerald-50 text-emerald-950',
  warning: 'border-amber-300 bg-amber-50 text-amber-950',
  error: 'border-red-300 bg-red-50 text-red-950',
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(0)
  const timers = useRef(new Map())

  const dismiss = useCallback((id) => {
    const timer = timers.current.get(id)
    if (timer) window.clearTimeout(timer)
    timers.current.delete(id)
    setToasts((current) => current.filter((item) => item.id !== id))
  }, [])

  const toast = useCallback((message, { type = 'info', duration = 5000 } = {}) => {
    const text = String(message ?? '').trim()
    if (!text) return null

    const id = ++nextId.current
    const safeType = Object.hasOwn(TOAST_STYLES, type) ? type : 'info'
    setToasts((current) => [...current, { id, text, type: safeType }])
    if (Number.isFinite(duration) && duration > 0) {
      timers.current.set(id, window.setTimeout(() => dismiss(id), duration))
    }
    return id
  }, [dismiss])

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer))
    timers.current.clear()
  }, [])

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ol className="fixed right-3 top-3 z-[100] flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-2" aria-label="Notifications">
        {toasts.map((item) => (
          <li
            key={item.id}
            className={`flex items-start justify-between gap-3 rounded-xl border p-3 text-sm shadow-lg ${TOAST_STYLES[item.type]}`}
            role={item.type === 'error' ? 'alert' : 'status'}
          >
            <span>{item.text}</span>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="shrink-0 rounded px-2 py-1 font-semibold underline focus-visible:outline focus-visible:outline-2"
              aria-label="Dismiss notification"
            >
              Dismiss
            </button>
          </li>
        ))}
      </ol>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (context) return context
  return {
    toast: () => null,
    dismiss: () => {},
    showToast: () => null,
  }
}
