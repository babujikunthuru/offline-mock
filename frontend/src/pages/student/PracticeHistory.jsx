import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'

function formatDate(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function formatDuration(startedAt, endedAt) {
  if (!startedAt || !endedAt) return '—'
  const seconds = Math.max(0, Math.round((new Date(endedAt) - new Date(startedAt)) / 1000))
  if (!Number.isFinite(seconds)) return '—'
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes} min` : `${seconds} sec`
}

function getStatusLabel(status) {
  if (!status) return 'Status unavailable'
  return status.replace(/[_-]+/g, ' ')
}

export default function PracticeHistory() {
  const [sessions, setSessions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [subjectFilter, setSubjectFilter] = useState('')

  useEffect(() => {
    let active = true
    axiosClient.get('/interview/sessions')
      .then((result) => {
        if (!active) return
        const rows = Array.isArray(result) ? result : result?.sessions
        setSessions(Array.isArray(rows) ? rows : [])
      })
      .catch((reason) => {
        if (active) setError(reason.message || 'Unable to load practice history.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [retryKey])

  function retryHistory() {
    setLoading(true)
    setError('')
    setRetryKey((current) => current + 1)
  }

  const subjects = useMemo(
    () => [...new Set(sessions.map((session) => session.noteSetTitle || 'Interview practice'))].sort(),
    [sessions],
  )
  const filteredSessions = useMemo(() => {
    const query = search.trim().toLowerCase()
    return sessions.filter((session) => {
      const title = session.noteSetTitle || 'Interview practice'
      const matchesSearch = !query || title.toLowerCase().includes(query)
      const matchesStatus = !statusFilter || session.status === statusFilter
      const matchesSubject = !subjectFilter || title === subjectFilter
      return matchesSearch && matchesStatus && matchesSubject
    })
  }, [search, sessions, statusFilter, subjectFilter])

  const completedSessions = sessions.filter((session) => session.status === 'completed')
  const scoredSessions = completedSessions.filter((session) => Number.isFinite(session.totalScore))
  const averageScore = scoredSessions.length
    ? `${Math.round(scoredSessions.reduce((total, session) => total + session.totalScore, 0) / scoredSessions.length)}%`
    : '—'

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-700">Your saved practice</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Practice history</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Review your interview sessions and open saved reports for answer-by-answer feedback.</p>
      </header>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p role="alert" className="text-sm font-medium text-red-800">{error}</p>
          <button
            type="button"
            onClick={retryHistory}
            className="mt-3 min-h-10 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-white"
          >
            Retry loading history
          </button>
        </div>
      )}

      <section aria-label="History summary" className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-slate-600">Sessions saved</p>
          <p className="mt-2 text-3xl font-bold text-slate-950">{sessions.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-slate-600">Completed sessions</p>
          <p className="mt-2 text-3xl font-bold text-slate-950">{completedSessions.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-slate-600">Average completed score</p>
          <p className="mt-2 text-3xl font-bold text-primary-700">{averageScore}</p>
          <p className="mt-1 text-xs text-slate-600">Calculated from completed sessions with a saved score</p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-teal-700">Session archive</p>
            <h2 className="mt-1 text-xl font-bold text-slate-950">All sessions</h2>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            <label>
              <span className="sr-only">Search history</span>
              <input
                aria-label="Search history"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search subjects"
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
              />
            </label>
            <label>
              <span className="sr-only">Filter by subject</span>
              <select
                aria-label="Filter by subject"
                value={subjectFilter}
                onChange={(event) => setSubjectFilter(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
              >
                <option value="">All subjects</option>
                {subjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
              </select>
            </label>
            <label>
              <span className="sr-only">Filter by session status</span>
              <select
                aria-label="Filter by session status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
              >
                <option value="">All statuses</option>
                {[...new Set(sessions.map((session) => session.status).filter(Boolean))].sort().map((status) => (
                  <option key={status} value={status}>{getStatusLabel(status)}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {loading && <p role="status" className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Loading practice history...</p>}
        {!loading && !error && sessions.length === 0 && (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-9 text-center">
            <p className="font-semibold text-slate-950">No sessions saved yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-600">Complete an interview practice session and it will appear here with its saved report.</p>
            <Link to="/student/setup" className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-primary-700 px-4 py-2 text-sm font-bold text-white hover:bg-primary-800">
              Start practicing
            </Link>
          </div>
        )}
        {!loading && !error && sessions.length > 0 && filteredSessions.length === 0 && (
          <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No sessions match your search or status filter.</p>
        )}
        {!loading && !error && filteredSessions.length > 0 && (
          <ul aria-label="Session results" className="mt-5 space-y-3">
            {filteredSessions.map((session) => {
              const score = session.status === 'completed' && Number.isFinite(session.totalScore)
                ? `${Math.round(session.totalScore)}%`
                : '—'
              return (
                <li key={session.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4 transition hover:border-primary-300 hover:bg-white sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-950">{session.noteSetTitle || 'Interview practice'}</p>
                      <p className="mt-1 text-sm text-slate-600">
                        {formatDate(session.endedAt || session.startedAt) || 'Date unavailable'}
                        {' · '}
                        {formatDuration(session.startedAt, session.endedAt)}
                        {session.style ? ` · ${session.style}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="rounded-full bg-primary-50 px-3 py-1 text-sm font-bold text-primary-700">{score}</span>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                        session.status === 'completed'
                          ? 'bg-success-50 text-success-700'
                          : 'bg-slate-200 text-slate-700'
                      }`}>
                        {getStatusLabel(session.status)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-600">{session.mode ? `${session.mode} mode` : 'Mode unavailable'}</span>
                    <div className="flex flex-wrap gap-2">
                      {['active', 'paused'].includes(session.status) && (
                        <Link
                          to={`/student/interview?sessionId=${encodeURIComponent(session.id)}`}
                          className="inline-flex min-h-10 items-center rounded-lg border border-primary-300 bg-white px-3 py-2 text-sm font-semibold text-primary-700 hover:border-primary-500 hover:bg-primary-50"
                        >
                          Resume interview
                        </Link>
                      )}
                      <Link
                        to={`/student/report/${session.id}`}
                        className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-primary-500 hover:text-primary-700"
                      >
                        View report <span aria-hidden="true" className="ml-2">→</span>
                      </Link>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </main>
  )
}
