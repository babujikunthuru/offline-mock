import { useEffect, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import {
  connectSocket,
  getSocketStatus,
  subscribeSocketStatus,
} from '../../api/socketClient'
import { useAuth } from '../../context/AuthContext'

const LINKS_BY_ROLE = {
  student: [
    ['Dashboard', '/student/dashboard'],
    ['Notes', '/student/notes'],
    ['Interview setup', '/student/setup'],
    ['Drills', '/student/drills'],
    ['Settings', '/student/settings'],
  ],
  admin: [
    ['Dashboard', '/admin/dashboard'],
    ['Content', '/admin/content'],
    ['Rubric', '/admin/rubric'],
  ],
}

export default function Navbar() {
  const { user, role, token, logout } = useAuth()
  const navigate = useNavigate()
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine)
  const [backendOnline, setBackendOnline] = useState(null)
  const [socketStatus, setSocketStatus] = useState(getSocketStatus)

  useEffect(() => {
    let active = true
    const checkBackend = () => {
      if (!navigator.onLine) {
        setBackendOnline(null)
        return
      }
      axiosClient.get('/health', { timeout: 2500 })
        .then(() => {
          if (active) setBackendOnline(true)
        })
        .catch(() => {
          if (active) setBackendOnline(false)
        })
    }
    const updateBrowserStatus = () => {
      const online = navigator.onLine
      setBrowserOnline(online)
      if (online) checkBackend()
      else setBackendOnline(null)
    }

    checkBackend()
    const interval = window.setInterval(checkBackend, 12000)
    window.addEventListener('online', updateBrowserStatus)
    window.addEventListener('offline', updateBrowserStatus)
    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('online', updateBrowserStatus)
      window.removeEventListener('offline', updateBrowserStatus)
    }
  }, [])

  useEffect(() => {
    if (!token) return undefined

    let reconnectTimer
    const unsubscribe = subscribeSocketStatus((status) => {
      setSocketStatus(status)
      if (status === 'offline') {
        window.clearTimeout(reconnectTimer)
        reconnectTimer = window.setTimeout(() => {
          if (localStorage.getItem('talkready-token') === token && getSocketStatus() === 'offline') {
            connectSocket(token)
          }
        }, 200)
      }
    })
    connectSocket(token)

    return () => {
      window.clearTimeout(reconnectTimer)
      unsubscribe()
    }
  }, [token])

  const signOut = () => {
    logout()
    navigate('/login', { replace: true })
  }

  if (!user || !role) return null

  const links = LINKS_BY_ROLE[role] || []
  const browserLabel = browserOnline ? 'Browser online' : 'Browser offline'
  const backendLabel = backendOnline === null
    ? 'Backend status unknown'
    : backendOnline
      ? 'Backend online'
      : 'Backend offline'
  const socketLabel = socketStatus === 'connected'
    ? 'Socket connected'
    : socketStatus === 'reconnecting'
      ? 'Socket reconnecting'
      : 'Socket offline'

  return (
    <header className="border-b border-slate-300 bg-white px-3 py-3 sm:px-6">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
        <nav aria-label={`${role} navigation`} className="flex flex-wrap items-center gap-1">
          {links.map(([label, to]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `min-h-10 rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-teal-900 text-white' : 'text-slate-900 hover:bg-slate-100'}`}
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-900">{user.name || role}</span>
          <div className="flex flex-wrap gap-1 text-xs font-semibold" aria-label="Connection status">
            <span className={`rounded-full px-2 py-1 ${browserOnline ? 'bg-emerald-100 text-emerald-950' : 'bg-red-100 text-red-950'}`} role="status">{browserLabel}</span>
            <span className={`rounded-full px-2 py-1 ${backendOnline ? 'bg-emerald-100 text-emerald-950' : backendOnline === false ? 'bg-red-100 text-red-950' : 'bg-amber-100 text-amber-950'}`} role="status">{backendLabel}</span>
            <span className={`rounded-full px-2 py-1 ${socketStatus === 'connected' ? 'bg-emerald-100 text-emerald-950' : 'bg-amber-100 text-amber-950'}`} role="status">{socketLabel}</span>
          </div>
          <button type="button" onClick={signOut} className="min-h-10 rounded-lg border border-slate-500 px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100">
            Sign out
          </button>
        </div>
      </div>
    </header>
  )
}
