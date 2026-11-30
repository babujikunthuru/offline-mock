import { useEffect, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import axiosClient from '../../api/axiosClient.js'
import { getSocketStatus, subscribeSocketStatus } from '../../api/socketClient.js'
import { useAuth } from '../../context/AuthContext.js'

const navigation = {
  student: [
    { label: 'Dashboard', to: '/student/dashboard' },
    { label: 'Notes', to: '/student/notes' },
    { label: 'Practice', to: '/student/setup' },
    { label: 'Skill drills', to: '/student/drills' },
    { label: 'Settings', to: '/student/settings' },
  ],
  admin: [
    { label: 'Dashboard', to: '/admin/dashboard' },
    { label: 'Content', to: '/admin/content' },
    { label: 'Rubric', to: '/admin/rubric' },
  ],
}

export default function Navbar() {
  const { user, role, logout } = useAuth()
  const navigate = useNavigate()
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine)
  const [backendOnline, setBackendOnline] = useState(null)
  const [socketStatus, setSocketStatus] = useState(getSocketStatus)

  useEffect(() => {
    const markOnline = () => setBrowserOnline(true)
    const markOffline = () => setBrowserOnline(false)
    window.addEventListener('online', markOnline)
    window.addEventListener('offline', markOffline)
    return () => {
      window.removeEventListener('online', markOnline)
      window.removeEventListener('offline', markOffline)
    }
  }, [])

  useEffect(() => subscribeSocketStatus(setSocketStatus), [])

  useEffect(() => {
    let active = true
    const checkBackend = () => {
      axiosClient.get('/health', { timeout: 5000 })
        .then(() => {
          if (active) setBackendOnline(true)
        })
        .catch(() => {
          if (active) setBackendOnline(false)
        })
    }

    checkBackend()
    const intervalId = window.setInterval(checkBackend, 15000)
    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [])

  const signOut = () => {
    logout()
    navigate('/login', { replace: true })
  }

  let connectionLabel = 'Online'
  let indicatorColor = 'bg-success-500'
  if (!browserOnline) {
    connectionLabel = 'Browser offline'
    indicatorColor = 'bg-danger-500'
  } else if (backendOnline === false) {
    connectionLabel = 'Backend offline'
    indicatorColor = 'bg-danger-500'
  } else if (backendOnline === null) {
    connectionLabel = 'Checking backend…'
    indicatorColor = 'bg-warning-500'
  } else if (socketStatus === 'reconnecting') {
    connectionLabel = 'Reconnecting…'
    indicatorColor = 'bg-warning-500'
  } else if (socketStatus !== 'connected') {
    connectionLabel = 'Socket offline'
    indicatorColor = 'bg-warning-500'
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/50 bg-navy-900 text-white shadow-lg shadow-slate-950/10">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <Link className="flex items-center gap-2 font-bold tracking-tight text-white" to="/">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-primary-500 to-teal-500 text-sm shadow-lg">TR</span>
          <span>TalkReady</span>
        </Link>
        <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-2">
          {(navigation[role] || []).map((item) => (
            <NavLink
              className={({ isActive }) => `focus-ring rounded-lg px-3 py-2 text-sm font-medium transition ${
                isActive ? 'bg-primary-600 text-white shadow-md shadow-primary-900/20' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
              key={item.to}
              to={item.to}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-4">
          <span
            aria-live="polite"
            className="inline-flex items-center gap-2 text-sm text-slate-300"
            title={`Browser: ${browserOnline ? 'online' : 'offline'}; backend: ${
              backendOnline === null ? 'checking' : backendOnline ? 'online' : 'offline'
            }; socket: ${socketStatus}`}
          >
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${indicatorColor}`} />
            {connectionLabel}
          </span>
          <span className="hidden text-sm text-slate-300 sm:inline">{user?.name || user?.email}</span>
          <button
            className="focus-ring rounded-lg border border-slate-600 px-3 py-2 text-sm font-semibold text-slate-100 hover:border-primary-500 hover:bg-slate-800"
            onClick={signOut}
            type="button"
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  )
}
