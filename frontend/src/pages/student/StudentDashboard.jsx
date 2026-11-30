import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'

export default function StudentDashboard() {
  const [progress, setProgress] = useState({ streakDays: 0, weakTopics: [], recentSessions: [] })
  const [notes, setNotes] = useState([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    Promise.all([
      axiosClient.get('/progress/me').catch(() => ({ streakDays: 0, weakTopics: [], recentSessions: [] })),
      axiosClient.get('/notes').catch(() => ({ noteSets: [] })),
    ]).then(([progressResult, notesResult]) => {
      setProgress(progressResult)
      const rows = notesResult?.noteSets || notesResult || []
      setNotes(rows.map((note) => ({ ...note, id: note.id || note._id })))
      setLoading(false)
    })
  }, [])
  const prebuilt = notes.filter((note) => note.source === 'prebuilt')
  const practiceCards = [
    { title: 'Java Basics', fallback: 'Java' },
    { title: 'Python Basics', fallback: 'Python' },
    { title: 'DBMS', fallback: 'DBMS' },
    { title: 'Operating Systems', fallback: 'OS' },
    { title: 'HR Interview', fallback: 'HR' },
    { title: 'Communication', fallback: 'Communication' },
  ]
  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <h1 className="text-3xl font-bold text-slate-950">Student dashboard</h1>
      {loading ? (
        <p className="mt-6 text-slate-600" role="status">Loading dashboard…</p>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <section className="rounded-card border border-slate-200 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-lg">
            <p className="text-sm font-semibold text-slate-600">Daily practice streak</p>
            <p className="mt-2 text-4xl font-bold text-primary-700">{progress.streakDays} days</p>
          </section>
          <section className="rounded-card border border-slate-200 bg-white p-5 shadow-card lg:col-span-2">
            <h2 className="text-lg font-bold">Top weak topics</h2>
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
                    <span>Practice this · {topic.avgScore}%</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-600">Complete a few sessions to reveal weak topics.</p>
            )}
          </section>

          <section className="lg:col-span-3">
            <h2 className="text-xl font-bold">Quick start</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {practiceCards.map((card) => {
                const note = prebuilt.find((item) => item.title === card.title)
                return (
                  <Link
                    key={card.title}
                    to={note ? `/student/setup?noteSetId=${note.id || note._id}` : '/student/notes'}
                    className="rounded-card border border-slate-200 bg-white p-4 font-semibold text-slate-900 shadow-sm hover:border-primary-500 hover:bg-primary-50"
                  >
                    {card.fallback}
                    {note && <span className="mt-1 block text-sm font-normal text-slate-600">{note.topicCount || 0} topics · {note.questionCount || 0} questions</span>}
                  </Link>
                )
              })}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Link to="/student/notes" className="rounded-card border border-slate-200 bg-white p-4 font-semibold">Use My Notes</Link>
              <Link to="/student/drills" className="rounded-card border border-slate-200 bg-white p-4 font-semibold">Communication drills</Link>
            </div>
          </section>

          <section className="lg:col-span-3">
            <h2 className="text-xl font-bold">Recent sessions</h2>
            {progress.recentSessions?.length ? (
              <div className="mt-3 space-y-2">
                {progress.recentSessions.slice(0, 5).map((session) => (
                  <Link
                    key={session.id}
                    to={`/student/report/${session.id}`}
                    className="flex justify-between rounded-lg border border-slate-200 bg-white px-4 py-3"
                  >
                    <span>{session.noteSetTitle}</span>
                    <span>Score: {session.totalScore}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-600">No interview sessions yet.</p>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
