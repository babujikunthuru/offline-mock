import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'

function formatDate(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function formatDuration(startedAt, endedAt) {
  if (!startedAt || !endedAt) return null
  const seconds = Math.max(0, Math.round((new Date(endedAt) - new Date(startedAt)) / 1000))
  if (!Number.isFinite(seconds)) return null
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes} min` : `${seconds} sec`
}

export default function SessionReport() {
  const { id } = useParams()
  const [request, setRequest] = useState({ id: null, report: null, error: '' })
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    let active = true
    axiosClient.get(`/interview/${id}/report`)
      .then((result) => {
        if (active) setRequest({ id, report: result, error: '' })
      })
      .catch((reason) => {
        if (active) setRequest({ id, report: null, error: reason.message || 'Unable to load this report' })
      })
    return () => { active = false }
  }, [id, retryKey])

  const loading = request.id !== id
  const report = loading ? null : request.report
  const error = loading ? '' : request.error

  if (error) {
    return (
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-6 sm:py-8">
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">{error}</p>
        <button
          type="button"
          onClick={() => {
            setRequest({ id: null, report: null, error: '' })
            setRetryKey((current) => current + 1)
          }}
          className="min-h-11 rounded-xl bg-primary-700 px-4 py-2 font-semibold text-white hover:bg-primary-800"
        >
          Retry loading report
        </button>
      </main>
    )
  }
  if (loading || !report) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8" role="status">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-56 rounded bg-slate-200" />
          <div className="h-28 rounded-2xl bg-slate-200" />
          <div className="h-44 rounded-2xl bg-slate-200" />
        </div>
        <span className="sr-only">Loading report…</span>
      </main>
    )
  }
  const session = report.session || {}
  const answers = report.answers || []
  const primaryAnswers = answers.filter((answer) => answer.followUpOf == null)
  const overallScore = Number.isFinite(session.totalScore) ? `${Math.round(session.totalScore)}%` : '—'
  const completedAt = formatDate(session.endedAt)
  const duration = formatDuration(session.startedAt, session.endedAt)

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-700">Practice history</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Session report</h1>
          <p className="mt-2 text-sm text-slate-600">{session.noteSetId?.title || 'Interview practice'}</p>
        </div>
        <Link to="/student/dashboard" className="inline-flex min-h-10 items-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Back to dashboard
        </Link>
      </header>
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-slate-600">Overall score</p>
          <p className="mt-2 text-3xl font-bold text-primary-700">{overallScore}</p>
          <p className="mt-1 text-xs text-slate-600">Rubric-based interview score</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-slate-600">Questions answered</p>
          <p className="mt-2 text-3xl font-bold text-slate-950">{primaryAnswers.length}</p>
          <p className="mt-1 text-xs text-slate-600">Follow-up attempts are excluded</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-slate-600">Session details</p>
          <p className="mt-2 text-lg font-bold capitalize text-slate-950">{session.status || 'Status unavailable'}</p>
          <p className="mt-1 text-xs text-slate-600">{[completedAt, duration].filter(Boolean).join(' · ') || 'Date and duration unavailable'}</p>
        </div>
      </section>
      {primaryAnswers.length ? (
        <section className="space-y-4" aria-label="Question feedback">
          {primaryAnswers.map((answer, index) => (
            <article key={answer._id || index} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-primary-700">Question {index + 1}</p>
                  <h2 className="mt-2 text-lg font-bold leading-7 text-slate-950">{answer.questionId?.text || `Response ${index + 1}`}</h2>
                </div>
                <span className="shrink-0 rounded-full bg-primary-50 px-3 py-1.5 text-sm font-bold text-primary-700">
                  {Number.isFinite(answer.finalScore) ? `${Math.round(answer.finalScore)}%` : 'Not scored'}
                </span>
              </div>
              <div className="mt-4 rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">Your response</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{answer.transcript || 'No response transcript was saved.'}</p>
              </div>
              {answer.coaching?.tips?.length > 0 && (
                <div className="mt-4">
                  <h3 className="text-sm font-bold text-slate-950">Coaching tips</h3>
                  <ul className="mt-2 space-y-2">
                    {answer.coaching.tips.map((tip) => <li key={tip} className="rounded-lg border border-slate-200 px-3 py-2 text-sm leading-5 text-slate-700">{tip}</li>)}
                  </ul>
                </div>
              )}
              {answer.sayItBetter && (
                <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 p-4">
                  <p className="text-sm font-bold text-teal-900">A stronger way to say it</p>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{answer.sayItBetter}</p>
                </div>
              )}
            </article>
          ))}
        </section>
      ) : (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm leading-6 text-slate-600">
          No answer records are available for this session.
        </p>
      )}
    </main>
  )
}
