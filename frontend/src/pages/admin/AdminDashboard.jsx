import { useEffect, useState } from 'react'
import axiosClient from '../../api/axiosClient'
import { connectSocket } from '../../api/socketClient'
import { AUTH_TOKEN_KEY } from '../../api/axiosClient'

export default function AdminDashboard() {
  const [analytics, setAnalytics] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const load = () => {
      axiosClient.get('/admin/analytics')
        .then((result) => {
          if (active) setAnalytics(result)
        })
        .catch((reason) => {
          if (active) setError(reason.message)
        })
    }
    load()
    const interval = window.setInterval(load, 5000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [])
  useEffect(() => {
    const token = localStorage.getItem(AUTH_TOKEN_KEY)
    if (!token) return undefined
    const socket = connectSocket(token)
    const onFeed = (feed) => {
      setAnalytics((current) => {
        if (!current) return current
        const sessions = (current.activeSessions || []).filter((session) => session.id !== feed.sessionId)
        if (feed.state !== 'WRAPUP' && feed.state !== 'PAUSED') {
          sessions.unshift({
            id: feed.sessionId,
            studentName: feed.studentName,
            state: feed.state,
            remainingSec: current.activeSessions?.find((session) => session.id === feed.sessionId)?.remainingSec || 0,
          })
        }
        return { ...current, activeSessions: sessions }
      })
    }
    socket.on('admin:live_feed', onFeed)
    return () => socket.off('admin:live_feed', onFeed)
  }, [])
  if (error) return <main className="mx-auto max-w-6xl px-6 py-8"><p role="alert">{error}</p></main>
  if (!analytics) return <main className="mx-auto max-w-6xl px-6 py-8" role="status">Loading analytics…</main>
  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-slate-950">Admin dashboard</h1>
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <section className="rounded-card border border-slate-200 bg-white p-5 shadow-card"><p className="text-sm text-slate-500">Batch average</p><p className="mt-2 text-3xl font-bold text-primary-700">{Math.round(analytics.batchAvgScore || 0)}</p></section>
        <section className="rounded-card border border-slate-200 bg-white p-5 shadow-card"><p className="text-sm text-slate-500">Students</p><p className="mt-2 text-3xl font-bold text-slate-900">{analytics.totals?.students || 0}</p></section>
        <section className="rounded-card border border-slate-200 bg-white p-5 shadow-card"><p className="text-sm text-slate-500">Sessions</p><p className="mt-2 text-3xl font-bold text-slate-900">{analytics.totals?.sessions || 0}</p></section>
      </div>
      <section className="mt-6 rounded-card border border-slate-200 bg-white p-5">
        <h2 className="text-xl font-bold">Weak topic distribution</h2>
        <div className="mt-3 space-y-2">{analytics.weakTopicDistribution?.map((topic) => <div key={topic.topic} className="flex justify-between rounded-lg bg-slate-50 px-4 py-3"><span>{topic.topic}</span><span>{Math.round(topic.avgScore)} · {topic.count} students</span></div>)}</div>
      </section>
      <section className="mt-6 rounded-card border border-slate-200 bg-white p-5">
        <h2 className="text-xl font-bold">Active sessions</h2>
        {analytics.activeSessions?.length ? <div className="mt-3 space-y-2">{analytics.activeSessions.map((session) => <div key={session.id} className="flex justify-between rounded-lg border border-slate-200 px-4 py-3"><span>{session.studentName}</span><span>{session.state || 'Active'} · {session.remainingSec}s</span></div>)}</div> : <p className="mt-3 text-slate-600">No active sessions.</p>}
      </section>
    </main>
  )
}
