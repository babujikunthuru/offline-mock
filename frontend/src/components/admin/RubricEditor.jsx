export default function RubricEditor({ contentWeight, onContentWeightChange }) {
  const content = Math.max(0, Math.min(100, Number(contentWeight) || 0))
  const delivery = 100 - content

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">Scoring weights</h2>
        <p className="text-sm font-semibold tabular-nums">{content}% + {delivery}% = 100%</p>
      </div>
      <label htmlFor="content-weight" className="mb-2 flex justify-between text-sm font-medium">
        <span>Content</span><span>{content}%</span>
      </label>
      <input
        id="content-weight"
        type="range"
        min="0"
        max="100"
        step="1"
        value={content}
        onChange={(event) => onContentWeightChange(Number(event.target.value))}
        className="w-full accent-teal-700"
      />
      <div className="mt-2 flex justify-between text-xs text-slate-500"><span>Delivery: {delivery}%</span><span>Adjusting content keeps the total at 100%</span></div>
    </section>
  )
}
