import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import RoleGuard from './components/common/RoleGuard'
import Navbar from './components/common/Navbar'
import { AuthProvider, useAuth } from './context/AuthContext'
import { InterviewProvider } from './context/InterviewContext'
import ErrorBoundary from './components/common/ErrorBoundary'
import { ToastProvider } from './context/ToastContext'

const Login = lazy(() => import('./pages/auth/Login'))
const Register = lazy(() => import('./pages/auth/Register'))
const LiveInterview = lazy(() => import('./pages/student/LiveInterview'))
const SessionReport = lazy(() => import('./pages/student/SessionReport'))
const SkillDrills = lazy(() => import('./pages/student/SkillDrills'))
const StudentDashboard = lazy(() => import('./pages/student/StudentDashboard'))
const NotesLibrary = lazy(() => import('./pages/student/NotesLibrary'))
const InterviewSetup = lazy(() => import('./pages/student/InterviewSetup'))
const Settings = lazy(() => import('./pages/student/Settings'))
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'))
const AdminContent = lazy(() => import('./pages/admin/AdminContent'))
const AdminRubric = lazy(() => import('./pages/admin/AdminRubric'))

function FocusedPage({ children }) {
  const { pathname } = useLocation()
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    let observer
    let timeout
    const focusHeading = () => {
      const heading = document.querySelector('main h1')
      if (!heading) return false
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
      document.title = `${heading.textContent.trim()} | TalkReady`
      setAnnouncement(`Page loaded: ${heading.textContent.trim()}`)
      return true
    }

    if (!focusHeading()) {
      observer = new MutationObserver(() => {
        if (focusHeading()) observer.disconnect()
      })
      observer.observe(document.getElementById('root'), { childList: true, subtree: true })
      timeout = window.setTimeout(() => observer.disconnect(), 3000)
    }
    return () => {
      observer?.disconnect()
      window.clearTimeout(timeout)
    }
  }, [pathname])

  return (
    <>
      <p className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>
      {children}
    </>
  )
}

function HomeRedirect() {
  const { loading, token, user } = useAuth()
  if (loading) return <main className="p-6" role="status">Loading your account…</main>
  if (!token || !user) return <Navigate to="/login" replace />
  return <Navigate to={user.role === 'admin' ? '/admin/dashboard' : '/student/dashboard'} replace />
}

function Guarded({ role, children }) {
  const { pathname } = useLocation()
  return (
    <RoleGuard role={role}>
      <FocusedPage key={pathname}>{children}</FocusedPage>
    </RoleGuard>
  )
}

function InterviewRoutes() {
  return (
    <InterviewProvider>
      <Outlet />
    </InterviewProvider>
  )
}

function AppRoutes() {
  const { loading, token, user } = useAuth()
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      {!loading && token && user && <Navbar />}
      <Suspense fallback={<main className="p-6" role="status">Loading page…</main>}>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/login" element={<FocusedPage><Login /></FocusedPage>} />
          <Route path="/register" element={<FocusedPage><Register /></FocusedPage>} />
          <Route path="/student/dashboard" element={<Guarded role="student"><StudentDashboard /></Guarded>} />
          <Route path="/student/notes" element={<Guarded role="student"><NotesLibrary /></Guarded>} />
          <Route path="/student/settings" element={<Guarded role="student"><Settings /></Guarded>} />
          <Route path="/student/drills" element={<Guarded role="student"><SkillDrills /></Guarded>} />
          <Route element={<InterviewRoutes />}>
            <Route path="/student/setup" element={<Guarded role="student"><InterviewSetup /></Guarded>} />
            <Route path="/student/interview" element={<Guarded role="student"><ErrorBoundary><LiveInterview /></ErrorBoundary></Guarded>} />
          </Route>
          <Route path="/student/report/:id" element={<Guarded role="student"><SessionReport /></Guarded>} />
          <Route path="/admin/dashboard" element={<Guarded role="admin"><AdminDashboard /></Guarded>} />
          <Route path="/admin/content" element={<Guarded role="admin"><AdminContent /></Guarded>} />
          <Route path="/admin/rubric" element={<Guarded role="admin"><AdminRubric /></Guarded>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
  )
}

function NotFound() {
  return (
    <FocusedPage>
      <main id="main-content" className="mx-auto max-w-xl p-8">
        <h1 className="text-2xl font-bold">Page not found</h1>
        <p className="mt-2 text-slate-700">This page is not available in the current frontend.</p>
        <Link className="mt-4 inline-block font-semibold text-teal-900 underline" to="/">Return to TalkReady</Link>
      </main>
    </FocusedPage>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <ToastProvider>
            <AppRoutes />
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
