export default function ScoreBreakdown({ content = 0, delivery = 0, contentWeight = 60, deliveryWeight = 40 }) {
  return (
    <section aria-label="Score breakdown" className="rounded-card border border-slate-200 bg-white p-4">
      <h2 className="font-bold">Score breakdown</h2>
      <div className="mt-4 space-y-3">
        <div><div className="flex justify-between text-sm"><span>Content · {contentWeight}%</span><strong>{content}</strong></div><div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-primary-600" style={{ width: `${Math.min(100, content)}%` }} /></div></div>
        <div><div className="flex justify-between text-sm"><span>Delivery · {deliveryWeight}%</span><strong>{delivery}</strong></div><div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-success-700" style={{ width: `${Math.min(100, delivery)}%` }} /></div></div>
      </div>
    </section>
  )
}
