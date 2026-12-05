import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import { useAuth } from '../../context/AuthContext.jsx'

function formatDate(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return 'Duration unavailable'
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return minutes ? `${minutes}m ${remainingSeconds}s` : `${remainingSeconds}s`
}

function Metric({ label, value, detail }) {
  return (
    <section className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-card">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary-600 to-teal-500" />
      <p className="text-sm font-semibold text-slate-600">{label}</p>
      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950">{value}</p>
      {detail && <p className="mt-2 text-sm leading-5 text-slate-600">{detail}</p>}
    </section>
  )
}

export default function StudentDashboard() {
  const { user } = useAuth()
  const [progress, setProgress] = useState(null)
  const [notes, setNotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    let active = true
    let requestInFlight = false

    async function loadDashboard() {
      if (requestInFlight) return
      requestInFlight = true
      try {
        const [progressResult, notesResult] = await Promise.all([
          axiosClient.get('/progress/me'),
          axiosClient.get('/notes'),
        ])
        if (!active) return
        const noteRows = Array.isArray(notesResult?.noteSets)
          ? notesResult.noteSets
          : Array.isArray(notesResult)
            ? notesResult
            : []
        setProgress(progressResult)
        setNotes(noteRows.map((note) => ({ ...note, id: note.id || note._id })))
        setError('')
      } catch (reason) {
        if (active) setError(reason.message || 'Unable to load your dashboard.')
      } finally {
        requestInFlight = false
        if (active) setLoading(false)
      }
    }

    loadDashboard()
    const intervalId = window.setInterval(loadDashboard, 30000)
    window.addEventListener('focus', loadDashboard)
    return () => {
      active = false
      window.clearInterval(intervalId)
      window.removeEventListener('focus', loadDashboard)
    }
  }, [retryKey])

  const prebuilt = notes.filter((note) => note.source === 'prebuilt')
  const practiceCards = [
    { title: 'Java Basics', fallback: 'Java' },
    { title: 'Python Basics', fallback: 'Python' },
    { title: 'DBMS', fallback: 'DBMS' },
    { title: 'Operating Systems', fallback: 'OS' },
    { title: 'HR Interview', fallback: 'HR' },
    { title: 'Communication', fallback: 'Communication' },
  ]

  if (loading) {
    return <main className="mx-auto max-w-7xl px-6 py-8" role="status">Loading dashboard…</main>
  }

  if (!progress) {
    return (
      <main className="mx-auto max-w-7xl px-6 py-8">
        <h1 className="text-3xl font-bold text-slate-950">Student dashboard</h1>
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
          {error || 'Dashboard data is unavailable.'}
        </p>
        <button
          type="button"
          onClick={() => setRetryKey((current) => current + 1)}
          className="mt-4 rounded-lg bg-primary-700 px-4 py-2 font-semibold text-white"
        >
          Retry
        </button>
      </main>
    )
  }

  const overallScore = Number.isFinite(progress.overallScore)
    ? `${Math.round(progress.overallScore)}%`
    : '—'
  const lastPractice = formatDate(progress.lastPracticeAt)
  const objectiveAnswers = progress.objectiveAnswers
  const firstName = user?.name?.trim().split(/\s+/)[0]
  const isNewLearner = !progress.totalSessions && !progress.questionsAttempted

  return (
    <main className="mx-auto max-w-7xl space-y-7 px-4 py-6 sm:px-6 sm:py-8">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-primary-700 px-6 py-7 text-white shadow-xl shadow-primary-950/15 sm:px-8 sm:py-9">
        <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full bg-teal-400/15 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-300">Your practice space</p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              Welcome back{firstName ? `, ${firstName}` : ''}
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-slate-200 sm:text-base">
              {isNewLearner
                ? 'Build your starting point with a focused interview practice session.'
                : `You have completed ${progress.totalSessions} ${progress.totalSessions === 1 ? 'session' : 'sessions'} so far. Keep building confidence one answer at a time.`}
            </p>
            {lastPractice && (
              <p className="mt-4 text-sm text-slate-300">Last practice · {lastPractice}</p>
            )}
          </div>
          <Link
            to="/student/setup"
            className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-950 shadow-lg transition hover:-translate-y-0.5 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-primary-700"
          >
            Start practicing <span aria-hidden="true" className="ml-2">→</span>
          </Link>
        </div>
      </section>
      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
          Dashboard refresh failed: {error}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Metric label="Daily practice streak" value={`${progress.streakDays || 0} days`} />
        <Metric label="Longest streak" value={`${progress.longestStreakDays || 0} days`} />
        <Metric label="Completed sessions" value={progress.totalSessions || 0} />
        <Metric label="Questions attempted" value={progress.questionsAttempted || 0} />
        <Metric label="Overall interview score" value={overallScore} detail="Average score from completed interview sessions." />
        <Metric
          label="Correct / incorrect"
          value={objectiveAnswers ? `${objectiveAnswers.correct} / ${objectiveAnswers.incorrect}` : 'Not tracked'}
          detail={objectiveAnswers ? 'Objective practice answers' : 'Interview answers are rubric-scored, not binary.'}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-primary-700">Based on your results</p>
              <h2 className="mt-1 text-lg font-bold">Topics to strengthen</h2>
            </div>
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-50 text-primary-700">↗</span>
          </div>
          {progress.weakTopics?.length ? (
            <div className="mt-3 space-y-2">
              {progress.weakTopics.slice(0, 3).map((topic) => (
                <Link
                  key={topic.topic}
                  to={`/student/setup?topic=${encodeURIComponent(topic.topic)}`}
                  aria-label="Practice this"
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold transition hover:-translate-y-0.5 hover:border-primary-300 hover:bg-primary-50"
                >
                  <span>{topic.topic}</span>
                  <span>{Math.round(topic.avgScore)}% · {topic.attempts} attempts</span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">Complete a session to see topic performance from your actual results.</p>
          )}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-teal-700">Personalized practice</p>
              <h2 className="mt-1 text-lg font-bold">Recommended topics</h2>
            </div>
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700">✦</span>
          </div>
          {progress.recommendedTopics?.length ? (
            <div className="mt-3 space-y-2">
              {progress.recommendedTopics.slice(0, 3).map((topic) => (
                <Link
                  key={topic.topic}
                  to={`/student/setup?topic=${encodeURIComponent(topic.topic)}`}
                  className="block rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold hover:border-primary-300 hover:bg-primary-50"
                >
                  Practice {topic.topic} · {Math.round(topic.avgScore)}% average
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">Recommendations appear after you have practice results.</p>
          )}
        </section>
      </div>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary-700">Your learning</p>
            <h2 className="mt-1 text-xl font-bold">Subject-wise progress</h2>
          </div>
        </div>
        {progress.subjectStats?.length ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {progress.subjectStats.map((subject) => (
              <Link
                key={subject.noteSetId || subject.subject}
                to={subject.noteSetId ? `/student/setup?noteSetId=${subject.noteSetId}` : '/student/setup'}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary-500 hover:shadow-card"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{subject.subject}</span>
                  <span className="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-bold text-primary-700">
                    {subject.completedSessions} {subject.completedSessions === 1 ? 'session' : 'sessions'}
                  </span>
                </span>
                <span className="mt-4 flex items-center justify-between text-sm text-slate-600">
                  <span>Average session score</span>
                  <span className="font-bold text-slate-950">
                    {Number.isFinite(subject.averageScore) ? `${Math.round(subject.averageScore)}%` : 'Not available'}
                  </span>
                </span>
                {Number.isFinite(subject.averageScore) && (
                  <span className="mt-2 block h-2 overflow-hidden rounded-full bg-slate-100">
                    <span
                      className="block h-full rounded-full bg-gradient-to-r from-primary-600 to-teal-500"
                      style={{ width: `${Math.min(100, Math.max(0, subject.averageScore))}%` }}
                    />
                  </span>
                )}
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Subject scores will appear after you complete an interview session.
          </p>
        )}
      </section>

      <section>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-primary-700">Get started</p>
          <h2 className="mt-1 text-xl font-bold">Quick start</h2>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {practiceCards.map((card) => {
            const note = prebuilt.find((item) => item.title === card.title)
            return (
              <Link
                key={card.title}
                to={note ? `/student/setup?noteSetId=${note.id}` : '/student/notes'}
                className="group flex min-h-24 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-primary-500 hover:shadow-card"
              >
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary-50 text-sm font-black text-primary-700">
                  {card.fallback.slice(0, 2).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-slate-950">{card.fallback}</span>
                  {note ? (
                    <span className="mt-1 block text-sm font-normal text-slate-600">
                      {note.topicCount} topics · {note.questionCount} questions
                    </span>
                  ) : (
                    <span className="mt-1 block text-sm font-normal text-slate-600">Browse your notes to practice</span>
                  )}
                </span>
                <span aria-hidden="true" className="text-lg text-slate-500 transition group-hover:translate-x-1 group-hover:text-primary-700">→</span>
              </Link>
            )
          })}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Link to="/student/notes" className="rounded-2xl border border-slate-200 bg-white p-4 font-semibold transition hover:border-primary-500">Use My Notes <span aria-hidden="true">→</span></Link>
          <Link to="/student/drills" className="rounded-2xl border border-slate-200 bg-white p-4 font-semibold transition hover:border-primary-500">Communication drills <span aria-hidden="true">→</span></Link>
        </div>
      </section>

      <section>
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary-700">Your latest work</p>
            <h2 className="mt-1 text-xl font-bold">Recent completed sessions</h2>
          </div>
          {progress.recentSessions?.length > 0 && (
            <span className="text-sm text-slate-600">{progress.recentSessions.length} recent</span>
          )}
        </div>
        {progress.recentSessions?.length ? (
          <div className="mt-4 space-y-2">
            {progress.recentSessions.slice(0, 5).map((session) => (
              <Link
                key={session.id}
                to={`/student/report/${session.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 transition hover:border-primary-500 hover:shadow-sm sm:px-5"
              >
                <span>
                  <span className="block font-semibold">{session.noteSetTitle || 'Interview session'}</span>
                  <span className="text-sm text-slate-600">
                    {formatDate(session.endedAt) || 'Completion date unavailable'} · {formatDuration(session.durationSec)}
                  </span>
                </span>
                <span className="text-sm font-semibold">
                  {Math.round(session.totalScore || 0)}% · {session.questionCount} questions
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-600">No completed sessions yet. Choose a subject above to get started.</p>
        )}
      </section>
    </main>
  )
}
