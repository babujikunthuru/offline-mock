import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import axiosClient from '../../api/axiosClient.js'
import { getSocketStatus, subscribeSocketStatus } from '../../api/socketClient.js'
import { useAuth } from '../../context/AuthContext.js'
import { useTheme } from '../../context/ThemeContext.js'

const navigation = {
  student: [
    { label: 'Dashboard', to: '/student/dashboard', icon: 'dashboard' },
    { label: 'My Notes', to: '/student/notes', icon: 'notes' },
    { label: 'Interview Practice', to: '/student/setup', icon: 'practice' },
    { label: 'Skill Drills', to: '/student/drills', icon: 'drills' },
    { label: 'Practice History', to: '/student/history', icon: 'dashboard' },
    { label: 'AI Assistant', to: '/student/assistant', icon: 'drills' },
    { label: 'Settings', to: '/student/settings', icon: 'settings' },
  ],
  admin: [
    { label: 'Dashboard', to: '/admin/dashboard', icon: 'dashboard' },
    { label: 'Content', to: '/admin/content', icon: 'notes' },
    { label: 'Rubric', to: '/admin/rubric', icon: 'settings' },
  ],
}

const iconPaths = {
  dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z',
  notes: 'M5 3h14v18H5z M8 7h8 M8 11h8 M8 15h5',
  practice: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z M4 17.5A2.5 2.5 0 0 1 6.5 15H20',
  drills: 'm12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M19 16l1 2.5 2.5 1-2.5 1L19 23l-1-2.5-2.5-1 2.5-1z',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 2.9-.2-.1a1.7 1.7 0 0 0-1.8.2l-.2.1h-3.4l-.1-.2a1.7 1.7 0 0 0-1.5-1l-.2-.1-2.9-1.7.1-.2a1.7 1.7 0 0 0-.2-1.8l-.1-.2v-3.4l.2-.1a1.7 1.7 0 0 0 1-1.5l.1-.2 1.7-2.9.2.1a1.7 1.7 0 0 0 1.8-.2l.2-.1h3.4l.1.2a1.7 1.7 0 0 0 1.5 1l.2.1 2.9 1.7-.1.2a1.7 1.7 0 0 0 .2 1.8l.1.2v3.4z',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  close: 'm6 6 12 12 M18 6 6 18',
  collapse: 'm15 18-6-6 6-6',
  expand: 'm9 18 6-6-6-6',
  person: 'M20 21a8 8 0 0 0-16 0 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  logout: 'M10 17l5-5-5-5 M15 12H3 M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6',
  sun: 'M12 3v2 M12 19v2 M5.64 5.64l1.42 1.42 M16.94 16.94l1.42 1.42 M3 12h2 M19 12h2 M5.64 18.36l1.42-1.42 M16.94 7.06l1.42-1.42 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  moon: 'M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13z',
}

function Icon({ name, className = 'h-5 w-5' }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      <path d={iconPaths[name]} />
    </svg>
  )
}

function getPageTitle(pathname, role) {
  if (role === 'student' && pathname.startsWith('/student/report/')) {
    return 'Session report'
  }
  return (navigation[role] || []).find((item) => item.to === pathname)?.label || 'Workspace'
}

function getInitials(user) {
  const words = String(user?.name || user?.email || 'Offline Ai').trim().split(/\s+/)
  return words.slice(0, 2).map((word) => word[0]?.toUpperCase()).join('')
}

export default function Navbar({ children }) {
  const { user, role, logout } = useAuth()
  const { theme, toggleTheme, persistenceError } = useTheme()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine)
  const [backendOnline, setBackendOnline] = useState(null)
  const [aiServiceOnline, setAiServiceOnline] = useState(null)
  const [socketStatus, setSocketStatus] = useState(getSocketStatus)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)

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
        .then((health) => {
          if (active) {
            setBackendOnline(true)
            setAiServiceOnline(health?.aiBridge === true)
          }
        })
        .catch(() => {
          if (active) {
            setBackendOnline(false)
            setAiServiceOnline(false)
          }
        })
    }

    checkBackend()
    const intervalId = window.setInterval(checkBackend, 15000)
    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [])

  function signOut() {
    logout()
    navigate('/login', { replace: true })
  }

  function closeMenus() {
    setMobileOpen(false)
    setProfileOpen(false)
  }

  let connectionLabel = 'Online'
  let indicatorColor = 'bg-success-700'
  if (!browserOnline) {
    connectionLabel = 'Browser offline'
    indicatorColor = 'bg-danger-700'
  } else if (backendOnline === false) {
    connectionLabel = 'Backend offline'
    indicatorColor = 'bg-danger-700'
  } else if (backendOnline === null) {
    connectionLabel = 'Checking backend…'
    indicatorColor = 'bg-warning-700'
  } else if (aiServiceOnline === false) {
    connectionLabel = 'AI service offline'
    indicatorColor = 'bg-danger-700'
  } else if (socketStatus === 'reconnecting') {
    connectionLabel = 'Reconnecting…'
    indicatorColor = 'bg-warning-700'
  } else if (socketStatus !== 'connected') {
    connectionLabel = 'Socket offline'
    indicatorColor = 'bg-warning-700'
  }

  const links = navigation[role] || []
  const pageTitle = getPageTitle(pathname, role)

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      {mobileOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-40 cursor-default bg-slate-950/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
          type="button"
        />
      )}

      <aside
        aria-label="Sidebar navigation"
        id="app-navigation"
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-slate-200 bg-navy-800 text-slate-200 shadow-xl transition-[width,transform] duration-200 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${sidebarCollapsed ? 'lg:w-20' : 'lg:w-64'}`}
      >
        <div className={`flex h-20 items-center border-b border-slate-200 px-5 ${sidebarCollapsed ? 'lg:justify-center lg:px-3' : 'justify-between'}`}>
          <Link
            aria-label="Offline Ai dashboard"
            className="flex min-w-0 items-center gap-3"
            onClick={closeMenus}
            to={role === 'admin' ? '/admin/dashboard' : '/student/dashboard'}
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary-500 to-teal-500 text-sm font-black text-white shadow-lg shadow-primary-900/30">
              OA
            </span>
            <span className={`truncate text-lg font-bold tracking-tight text-slate-950 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
              Offline Ai
            </span>
          </Link>
          <button
            aria-label="Close navigation"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen(false)}
            type="button"
          >
            <Icon name="close" />
          </button>
        </div>

        <p className={`px-5 pb-2 pt-6 text-xs font-bold uppercase tracking-[0.16em] text-slate-500 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
          {role === 'admin' ? 'Administration' : 'Workspace'}
        </p>
        <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3">
          {links.map((item) => (
            <NavLink
              aria-label={sidebarCollapsed ? item.label : undefined}
              className={({ isActive }) => `group flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                isActive
                  ? 'bg-primary-600 text-white shadow-md shadow-primary-900/25'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
              } ${sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''}`}
              key={item.to}
              onClick={closeMenus}
              title={sidebarCollapsed ? item.label : undefined}
              to={item.to}
            >
              <Icon className="h-5 w-5 shrink-0" name={item.icon} />
              <span className={sidebarCollapsed ? 'lg:hidden' : ''}>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className={`border-t border-slate-200 p-4 ${sidebarCollapsed ? 'lg:px-2' : ''}`}>
          <div className={`flex items-center gap-3 rounded-xl bg-slate-100 p-3 ${sidebarCollapsed ? 'lg:justify-center lg:bg-transparent lg:p-0' : ''}`}>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-50 text-xs font-bold text-primary-700">
              {getInitials(user)}
            </span>
            <span className={`min-w-0 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
              <span className="block truncate text-sm font-semibold text-slate-950">{user?.name || 'Offline Ai learner'}</span>
              <span className="block truncate text-xs text-slate-500">{role === 'admin' ? 'Administrator' : 'Student workspace'}</span>
            </span>
          </div>
          <button
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="mt-3 hidden w-full items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:flex"
            onClick={() => setSidebarCollapsed((current) => !current)}
            type="button"
          >
            <Icon name={sidebarCollapsed ? 'expand' : 'collapse'} />
            <span className="sr-only">{sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span>
          </button>
        </div>
      </aside>

      <div className={`min-h-screen transition-[padding] duration-200 ${sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'}`}>
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white text-slate-950 shadow-sm backdrop-blur">
          <div className="flex min-h-20 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                aria-controls="app-navigation"
                aria-expanded={mobileOpen}
                aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
                className="rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
                onClick={() => setMobileOpen((current) => !current)}
                type="button"
              >
                <Icon name={mobileOpen ? 'close' : 'menu'} />
              </button>
              <div className="min-w-0">
                <p className="hidden text-xs font-semibold uppercase tracking-[0.15em] text-slate-500 sm:block">Offline Ai workspace</p>
                <h1 className="truncate text-lg font-bold text-slate-950 sm:text-xl">{pageTitle}</h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-4">
              <span
                aria-live="polite"
                className="hidden items-center gap-2 text-xs font-semibold text-slate-600 sm:inline-flex"
                title={`Browser: ${browserOnline ? 'online' : 'offline'}; backend: ${
                  backendOnline === null ? 'checking' : backendOnline ? 'online' : 'offline'
                }; AI service: ${
                  aiServiceOnline === null ? 'checking' : aiServiceOnline ? 'online' : 'offline'
                }; socket: ${socketStatus}`}
              >
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${indicatorColor}`} />
                {connectionLabel}
              </span>
              <button
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="rounded-xl border border-slate-200 p-2.5 text-slate-700 hover:bg-slate-100"
                onClick={toggleTheme}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                type="button"
              >
                <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
              </button>
              <div className="relative">
                <button
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                  className="flex items-center gap-2 rounded-xl border border-slate-200 p-1.5 pr-2.5 text-left hover:bg-slate-100"
                  onClick={() => setProfileOpen((current) => !current)}
                  type="button"
                >
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary-50 text-sm font-bold text-primary-700">
                    {getInitials(user)}
                  </span>
                  <span className="hidden max-w-36 sm:block">
                    <span className="block truncate text-sm font-semibold text-slate-950">{user?.name || user?.email}</span>
                    <span className="block text-xs capitalize text-slate-500">{role}</span>
                  </span>
                  <span aria-hidden="true" className="hidden text-slate-500 sm:inline">⌄</span>
                </button>
                {profileOpen && (
                  <div
                    className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
                    role="menu"
                  >
                    <div className="border-b border-slate-200 px-3 py-2">
                      <p className="truncate text-sm font-semibold text-slate-950">{user?.name || 'Offline Ai learner'}</p>
                      <p className="truncate text-xs text-slate-500">{user?.email}</p>
                    </div>
                    {role === 'student' && (
                      <Link
                        className="mt-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
                        onClick={closeMenus}
                        role="menuitem"
                        to="/student/settings"
                      >
                        <Icon className="h-4 w-4" name="person" />
                        Account settings
                      </Link>
                    )}
                    <button
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-100"
                      onClick={signOut}
                      role="menuitem"
                      type="button"
                    >
                      <Icon className="h-4 w-4" name="logout" />
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>
        {persistenceError && (
          <p role="status" className="border-b border-warning-700 bg-warning-50 px-4 py-2 text-sm text-slate-800 sm:px-6 lg:px-8">
            {persistenceError}
          </p>
        )}
        <div className="min-h-[calc(100vh-5rem)]">{children}</div>
      </div>
    </div>
  )
}
