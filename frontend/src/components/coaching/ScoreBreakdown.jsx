function scoreLabel(value) {
  return value === undefined || value === null ? '—' : String(value)
}

function weightPercent(value, fallback) {
  const weight = Number(value)
  if (!Number.isFinite(weight)) return fallback
  return weight <= 1 ? weight * 100 : weight
}

function visualScore(value) {
  const score = Number(value)
  if (!Number.isFinite(score)) return 0
  return Math.max(0, Math.min(100, score <= 1 ? score * 100 : score))
}

export default function ScoreBreakdown({
  contentScore,
  deliveryScore,
  contentWeight = 0.6,
  deliveryWeight = 0.4,
}) {
  const contentWidth = weightPercent(contentWeight, 60)
  const deliveryWidth = weightPercent(deliveryWeight, 40)

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-label="Score breakdown">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">Score breakdown</h2>
        <p className="text-xs text-slate-500">Contribution weights from your report</p>
      </div>
      <div className="mb-4 flex h-3 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div className="h-full bg-teal-700" style={{ width: `${contentWidth}%` }} />
        <div className="h-full bg-violet-600" style={{ width: `${deliveryWidth}%` }} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="mb-1 flex justify-between gap-2 text-sm">
            <span className="font-semibold text-slate-800">Content ({scoreLabel(contentWeight <= 1 ? Number(contentWeight) * 100 : contentWeight)}%)</span>
            <span className="font-bold tabular-nums">{scoreLabel(contentScore)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="meter" aria-label="Content score" aria-valuemin="0" aria-valuemax="100" aria-valuenow={visualScore(contentScore)}>
            <div className="h-full rounded-full bg-teal-700" style={{ width: `${visualScore(contentScore)}%` }} />
          </div>
        </div>
        <div>
          <div className="mb-1 flex justify-between gap-2 text-sm">
            <span className="font-semibold text-slate-800">Delivery ({scoreLabel(deliveryWeight <= 1 ? Number(deliveryWeight) * 100 : deliveryWeight)}%)</span>
            <span className="font-bold tabular-nums">{scoreLabel(deliveryScore)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="meter" aria-label="Delivery score" aria-valuemin="0" aria-valuemax="100" aria-valuenow={visualScore(deliveryScore)}>
            <div className="h-full rounded-full bg-violet-600" style={{ width: `${visualScore(deliveryScore)}%` }} />
          </div>
        </div>
      </div>
    </section>
  )
}
