export default function HintLadder({ level = 0, onHint }) {
  return (
    <section aria-label="Interview hints" className="rounded-card border border-slate-200 bg-white p-4">
      <h2 className="font-bold">Hint ladder</h2>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[1, 2, 3].map((item) => (
          <span key={item} className={`rounded-lg border p-2 text-center text-xs font-semibold ${item <= level ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-slate-200 text-slate-400'}`}>
            Level {item}
          </span>
        ))}
      </div>
      <button type="button" onClick={onHint} disabled={level >= 3} className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Request hint</button>
    </section>
  )
}
