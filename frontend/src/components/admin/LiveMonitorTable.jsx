function formatUpdatedAt(value) {
  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return '—'
  return new Date(timestamp).toLocaleTimeString()
}

export default function LiveMonitorTable({ sessions }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3 font-semibold">Student</th>
            <th className="px-4 py-3 font-semibold">Question</th>
            <th className="px-4 py-3 font-semibold">State</th>
            <th className="px-4 py-3 font-semibold">Live WPM</th>
            <th className="px-4 py-3 font-semibold">Running score</th>
            <th className="px-4 py-3 font-semibold">Updated</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {sessions.length === 0 ? (
            <tr><td colSpan="6" className="px-4 py-8 text-center text-slate-500">No active student sessions.</td></tr>
          ) : sessions.map((session) => (
            <tr key={session.sessionId} className={session.stale ? 'bg-amber-50/60' : ''}>
              <td className="px-4 py-3 font-medium text-slate-900">
                {session.studentName || session.studentId || 'Student'}
                {session.stale && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Stale</span>}
              </td>
              <td className="px-4 py-3 tabular-nums">{session.questionIndex || 0}/{session.totalQuestions || 0}</td>
              <td className="px-4 py-3">{session.state || '—'}</td>
              <td className="px-4 py-3 tabular-nums">{session.liveWpm ?? '—'}</td>
              <td className="px-4 py-3 tabular-nums">{session.runningScore ?? '—'}</td>
              <td className="px-4 py-3 text-slate-600">{formatUpdatedAt(session.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
