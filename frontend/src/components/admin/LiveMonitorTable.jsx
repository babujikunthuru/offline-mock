export default function LiveMonitorTable({ sessions = [] }) {
  return (
    <section className="rounded-card border border-slate-200 bg-white p-4">
      <h2 className="font-bold">Live interview sessions</h2>
      {sessions.length ? <div className="mt-3 space-y-2">{sessions.map((session) => <div key={session.id} className="flex justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"><span>{session.studentName}</span><span>{session.state} · {session.remainingSec}s</span></div>)}</div> : <p className="mt-3 text-sm text-slate-600">No active sessions.</p>}
    </section>
  )
}
