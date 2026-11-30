import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import { getCachedData, cacheData } from '../../utils/indexedDb'
import { extractNoteSets, getNoteCounts, getNoteId, getNoteTitle } from '../../utils/notes'

function FlameIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-8 w-8 text-orange-700" aria-hidden="true">
      <path fill="currentColor" d="M13.5 2.5c.3 3.2-1.2 4.7-2.7 6.1C9.4 9.9 8 11.2 8 13.5a4 4 0 0 0 8 0c0-1.4-.7-2.5-1.8-3.5.2 1.8-.4 2.6-1.2 3.1.1-3.6-1-7.5-3.5-10.6.1 2.1-.6 3.4-1.7 4.6C6.2 9 5 10.8 5 13.5a7 7 0 0 0 14 0c0-4.1-2.3-7.8-5.5-11Z" />
    </svg>
  )
}

export default function StudentDashboard() {
  const [data, setData] = useState(null)
  const [offlineCopy, setOfflineCopy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      try {
        const [progress, notes] = await Promise.all([
          axiosClient.get('/progress/me', { signal: controller.signal }),
          axiosClient.get('/notes', { signal: controller.signal }),
        ])
        if (controller.signal.aborted) return
        const dashboardData = { progress, notes }
        setData(dashboardData)
        setOfflineCopy(false)
        cacheData('student-dashboard', dashboardData).catch((cacheError) => {
          if (!controller.signal.aborted) setError(`Dashboard loaded, but the offline copy could not be saved: ${cacheError.message}`)
        })
      } catch (requestError) {
        if (controller.signal.aborted) return
        if (requestError.status === 401 || requestError.status === 403) {
          setError(requestError.message)
          return
        }
        try {
          const cached = await getCachedData('student-dashboard')
          if (controller.signal.aborted) return
          if (cached) {
            setData(cached)
            setOfflineCopy(true)
          } else {
            setError(requestError.message)
          }
        } catch (cacheError) {
          setError(`${requestError.message} Offline copy unavailable: ${cacheError.message}`)
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    load()
    return () => controller.abort()
  }, [])

  if (loading) {
    return <main className="mx-auto max-w-5xl space-y-4 px-4 py-8" aria-busy="true"><div className="h-8 w-64 animate-pulse rounded bg-slate-200" /><div className="h-32 animate-pulse rounded-2xl bg-slate-100" /><p role="status" className="text-sm text-slate-500">Loading dashboard…</p></main>
  }

  if (!data) {
    return <main className="mx-auto max-w-3xl px-4 py-12"><h1 className="text-2xl font-bold">Dashboard unavailable</h1><p role="alert" className="mt-2 text-sm text-red-800">{error}</p></main>
  }

  const progress = data.progress || {}
  const notes = extractNoteSets(data.notes)
  const prebuiltNotes = notes.filter((note) => note.source === 'prebuilt')
  const ownNotes = notes.filter((note) => note.source === 'user')
  const weakTopics = Array.isArray(progress.weakTopics) ? progress.weakTopics.slice(0, 3) : []
  const recentSessions = Array.isArray(progress.recentSessions) ? progress.recentSessions : []
  const streakDays = Math.max(0, Number(progress.streakDays) || 0)

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">TalkReady</p>
          <h1 className="text-2xl font-bold sm:text-3xl">Student dashboard</h1>
        </div>
        {offlineCopy && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-950" role="status">Offline copy</span>}
      </header>
      {error && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="status">{error}</p>}
      <section className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2"><FlameIcon /><p className="text-sm font-semibold text-slate-700">Practice streak</p></div>
          <p className="mt-2 text-3xl font-bold">{streakDays} days</p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-sm text-slate-600">Practiced today</p><p className="mt-2 text-3xl font-bold">{progress.practicedToday ? 'Yes' : 'Not yet'}</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-sm text-slate-600">Available note sets</p><p className="mt-2 text-3xl font-bold">{notes.length}</p></article>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Quick start</h2>
            <p className="mt-1 text-sm text-slate-700">Choose a prebuilt pack or use your own notes.</p>
          </div>
          <Link to="/student/drills" className="min-h-10 rounded-lg border border-slate-500 px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100">Communication drills</Link>
        </div>
        <h3 className="mt-5 text-sm font-semibold text-slate-800">Prebuilt notes</h3>
        {prebuiltNotes.length ? (
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {prebuiltNotes.map((note) => {
              const id = getNoteId(note)
              const counts = getNoteCounts(note)
              return id ? (
                <Link
                  key={id}
                  to={`/student/setup?noteSetId=${encodeURIComponent(id)}`}
                  className="rounded-xl border border-slate-300 p-4 hover:border-teal-800 hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-800"
                >
                  <span className="block font-semibold text-slate-950">{getNoteTitle(note)}</span>
                  <span className="mt-1 block text-sm text-slate-700">{counts.topics} topics · {counts.questions} questions</span>
                </Link>
              ) : null
            })}
          </div>
        ) : (
          <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">Prebuilt note packs are not available yet.</p>
        )}
        <Link to="/student/notes" className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-teal-900 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-950">
          Use My Notes <span className="ml-2 text-teal-100">({ownNotes.length} available)</span>
        </Link>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="text-lg font-bold">Top topics to practice</h2>
        {weakTopics.length ? (
          <ul className="mt-3 space-y-2">
            {weakTopics.map((topic, index) => (
              <li key={`${topic.topic}-${index}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm">
                <div><span className="font-medium text-slate-900">{topic.topic || 'Topic'}</span><span className="ml-2 text-slate-700">Average score: {topic.avgScore ?? '—'}</span></div>
                <Link to={`/student/setup?topic=${encodeURIComponent(topic.topic || '')}`} className="min-h-10 rounded-lg border border-slate-500 px-3 py-2 font-semibold text-slate-900 hover:bg-white">Practice this</Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-slate-700">Complete an interview to get personalized topic suggestions.</p>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold">Recent sessions</h2>
        {recentSessions.length ? (
          <ul className="mt-3 space-y-2">
            {recentSessions.map((session, index) => {
              const id = session.id || session._id
              const content = <><span>{session.noteSetTitle || 'Interview session'}</span><span className="font-semibold tabular-nums">Score: {session.totalScore ?? '—'}</span></>
              return (
                <li key={id || index}>
                  {id ? (
                    <Link to={`/student/report/${encodeURIComponent(id)}`} className="flex flex-wrap justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-900 hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-800">{content}</Link>
                  ) : <div className="flex flex-wrap justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-900">{content}</div>}
                </li>
              )
            })}
          </ul>
        ) : <p className="mt-2 text-sm text-slate-700">No recent interviews yet. Start with a prebuilt pack or your own notes.</p>}
      </section>
    </main>
  )
}
