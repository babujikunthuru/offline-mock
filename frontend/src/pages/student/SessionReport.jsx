import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'

export default function SessionReport() {
  const { id } = useParams()
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    axiosClient.get(`/interview/${id}/report`)
      .then(setReport)
      .catch((reason) => setError(reason.message || 'Unable to load this report'))
  }, [id])

  if (error) return <main className="mx-auto max-w-5xl px-6 py-8"><p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p></main>
  if (!report) return <main className="mx-auto max-w-5xl px-6 py-8" role="status">Loading report…</main>
  const session = report.session || {}
  const answers = report.answers || []
  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <h1 className="text-3xl font-bold text-slate-950">Session report</h1>
      <section className="mt-5 grid gap-4 sm:grid-cols-3">
        <div className="rounded-card border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Overall score</p><p className="mt-2 text-4xl font-bold text-primary-700">{session.totalScore || 0}</p></div>
        <div className="rounded-card border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Questions answered</p><p className="mt-2 text-3xl font-bold">{answers.filter((answer) => answer.followUpOf == null).length}</p></div>
        <div className="rounded-card border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Status</p><p className="mt-2 text-xl font-bold">{session.status}</p></div>
      </section>
      <div className="mt-6 space-y-4">
        {answers.filter((answer) => answer.followUpOf == null).map((answer, index) => (
          <article key={answer._id || index} className="rounded-card border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-4">
              <h2 className="font-bold">Question {index + 1}</h2>
              <span className="rounded-full bg-primary-50 px-3 py-1 text-sm font-bold text-primary-700">{answer.finalScore || 0}</span>
            </div>
            <p className="mt-3 text-slate-800">{answer.transcript || 'No answer transcript'}</p>
            {answer.coaching?.tips?.length > 0 && <ul className="mt-4 list-disc pl-5 text-sm text-slate-700">{answer.coaching.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>}
            {answer.sayItBetter && <div className="mt-4 rounded-lg bg-slate-50 p-4"><p className="text-sm font-bold">Say it better</p><p className="mt-2 text-sm">{answer.sayItBetter}</p></div>}
          </article>
        ))}
      </div>
    </main>
  )
}
