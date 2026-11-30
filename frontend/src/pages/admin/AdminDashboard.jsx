import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { connectSocket, disconnectSocket } from '../../api/socketClient'
import { adminRequest, getAdminToken } from '../../api/adminClient'
import RoleGuard from '../../components/common/RoleGuard'
import LiveMonitorTable from '../../components/admin/LiveMonitorTable'

function unwrapArray(value, keys = []) {
  if (Array.isArray(value)) return value
  for (const key of keys) {
    if (Array.isArray(value?.[key])) return value[key]
  }
  return []
}

function normalizeSession(session) {
  return {
    ...session,
    sessionId: String(session.sessionId ?? session.id ?? session._id ?? ''),
    updatedAt: session.updatedAt || session.startedAt || new Date().toISOString(),
    stale: false,
  }
}

function isComplete(session) {
  return ['WRAPUP', 'COMPLETED', 'ABORTED', 'completed', 'aborted'].includes(session.state)
}

function AdminDashboardContent() {
  const [analytics, setAnalytics] = useState(null)
  const [students, setStudents] = useState([])
  const [sessions, setSessions] = useState([])
  const [threshold, setThreshold] = useState(60)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [socketStatus, setSocketStatus] = useState('connecting')
  const [selectedStudent, setSelectedStudent] = useState(null)
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const removalTimersRef = useRef(new Map())

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      adminRequest('/api/admin/analytics', { signal: controller.signal }),
      adminRequest('/api/admin/students', { signal: controller.signal }),
    ])
      .then(([analyticsResult, studentsResult]) => {
        if (controller.signal.aborted) return
        setAnalytics(analyticsResult)
        setStudents(unwrapArray(studentsResult, ['students', 'data']))
        const active = unwrapArray(analyticsResult?.activeSessions, ['activeSessions'])
          .map(normalizeSession)
        setSessions(active.filter((session) => session.sessionId))
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) setError(requestError.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [])

  useEffect(() => {
    const socket = connectSocket(getAdminToken())
    const addFeed = (feed) => {
      if (!feed?.sessionId) return
      const sessionId = String(feed.sessionId)
      const current = normalizeSession({ ...feed, sessionId, updatedAt: feed.updatedAt || new Date().toISOString() })
      const oldTimer = removalTimersRef.current.get(sessionId)
      if (oldTimer) {
        window.clearTimeout(oldTimer)
        removalTimersRef.current.delete(sessionId)
      }

      setSessions((existing) => {
        const withoutCurrent = existing.filter((session) => session.sessionId !== sessionId)
        return isComplete(current) ? [current, ...withoutCurrent] : [current, ...withoutCurrent]
      })

      if (isComplete(current)) {
        const timeout = window.setTimeout(() => {
          setSessions((existing) => existing.filter((session) => session.sessionId !== sessionId))
          removalTimersRef.current.delete(sessionId)
        }, 30000)
        removalTimersRef.current.set(sessionId, timeout)
      }
    }

    socket.off('admin:live_feed')
    socket.on('connect', () => setSocketStatus('connected'))
    socket.on('disconnect', () => setSocketStatus('reconnecting'))
    socket.on('connect_error', () => setSocketStatus('reconnecting'))
    socket.on('admin:live_feed', addFeed)

    const freshnessTimer = window.setInterval(() => {
      const now = Date.now()
      setSessions((existing) => existing.map((session) => {
        const updatedAt = new Date(session.updatedAt).getTime()
        return { ...session, stale: Number.isFinite(updatedAt) && now - updatedAt > 60000 }
      }))
    }, 10000)

    return () => {
      window.clearInterval(freshnessTimer)
      removalTimersRef.current.forEach((timer) => window.clearTimeout(timer))
      removalTimersRef.current.clear()
      socket.off('admin:live_feed', addFeed)
      socket.off('connect')
      socket.off('disconnect')
      socket.off('connect_error')
      disconnectSocket()
    }
  }, [])

  const topics = useMemo(() => unwrapArray(
    analytics?.weakTopicDistribution ?? analytics?.weakTopics,
    ['weakTopicDistribution', 'weakTopics'],
  ), [analytics])
  const filteredTopics = topics.filter((topic) => Number(topic.avgScore ?? topic.score) < threshold)
  const activeCount = Array.isArray(analytics?.activeSessions)
    ? analytics.activeSessions.length
    : Number(analytics?.activeSessions ?? analytics?.activeSessionCount ?? sessions.filter((session) => !isComplete(session)).length)

  const showHistory = useCallback(async (student) => {
    const studentId = student.id ?? student._id ?? student.studentId
    if (!studentId) {
      setHistoryError('This student does not have an ID in the response.')
      return
    }
    setSelectedStudent(student)
    setHistoryLoading(true)
    setHistoryError('')
    setHistory([])
    try {
      const result = await adminRequest(`/api/admin/students/${encodeURIComponent(studentId)}/history`)
      setHistory(unwrapArray(result, ['sessions', 'history']))
    } catch (requestError) {
      setHistoryError(requestError.message)
    } finally {
      setHistoryLoading(false)
    }
  }, [])

  const closeHistory = () => {
    setSelectedStudent(null)
    setHistory([])
    setHistoryError('')
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">TalkReady Admin</p>
          <h1 className="text-2xl font-bold sm:text-3xl">Dashboard</h1>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${socketStatus === 'connected' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-950'}`} role="status">
          Live feed: {socketStatus}
        </span>
      </header>

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-900" role="alert">{error}</p>}
      {loading ? (
        <p className="text-sm text-slate-600" role="status">Loading admin analytics…</p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <article className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-sm text-slate-600">Cohort average score</p>
              <p className="mt-2 text-3xl font-bold tabular-nums">{analytics?.batchAvgScore ?? analytics?.cohortAverageScore ?? '—'}</p>
            </article>
            <article className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-sm text-slate-600">Active sessions</p>
              <p className="mt-2 text-3xl font-bold tabular-nums">{activeCount}</p>
            </article>
            <article className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-sm text-slate-600">Topics below threshold</p>
              <p className="mt-2 text-3xl font-bold tabular-nums">{filteredTopics.length}</p>
            </article>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">Live student monitor</h2>
              <label className="flex items-center gap-2 text-sm">
                Alert threshold
                <input type="number" min="0" max="100" value={threshold} onChange={(event) => setThreshold(Number(event.target.value))} className="min-h-9 w-20 rounded-lg border border-slate-300 px-2" />
                <span className="text-slate-500">score</span>
              </label>
            </div>
            {filteredTopics.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {filteredTopics.map((topic) => (
                  <span key={topic.topic} className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-950">
                    {topic.topic}: {topic.avgScore ?? topic.score}
                  </span>
                ))}
              </div>
            )}
            <LiveMonitorTable sessions={sessions} />
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-bold">Students</h2>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">History</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.length === 0 ? <tr><td colSpan="3" className="px-4 py-7 text-center text-slate-500">No students found.</td></tr> : students.map((student, index) => {
                    const studentId = student.id ?? student._id ?? student.studentId ?? index
                    return (
                      <tr key={studentId}>
                        <td className="px-4 py-3 font-medium">{student.name || student.studentName || 'Student'}</td>
                        <td className="px-4 py-3 text-slate-600">{student.email || '—'}</td>
                        <td className="px-4 py-3"><a href="#student-history" onClick={(event) => { event.preventDefault(); showHistory(student) }} className="font-semibold text-teal-800 underline">View history</a></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {selectedStudent && (
        <section id="student-history" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{selectedStudent.name || selectedStudent.studentName || 'Student'} history</h2>
            <button type="button" onClick={closeHistory} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold">Close</button>
          </div>
          {historyLoading && <p role="status" className="text-sm text-slate-600">Loading history…</p>}
          {historyError && <p role="alert" className="text-sm text-red-800">{historyError}</p>}
          {!historyLoading && !historyError && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Notes</th><th className="px-3 py-2">Score</th><th className="px-3 py-2">Status</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {history.length === 0 ? <tr><td colSpan="4" className="px-3 py-5 text-center text-slate-500">No session history.</td></tr> : history.map((session) => (
                    <tr key={session.id || session._id}>
                      <td className="px-3 py-2">{session.startedAt ? new Date(session.startedAt).toLocaleDateString() : '—'}</td>
                      <td className="px-3 py-2">{session.noteSetTitle || session.noteSet || '—'}</td>
                      <td className="px-3 py-2 tabular-nums">{session.totalScore ?? session.finalScore ?? '—'}</td>
                      <td className="px-3 py-2">{session.status || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  )
}

export default function AdminDashboard() {
  return <RoleGuard role="admin"><AdminDashboardContent /></RoleGuard>
}
