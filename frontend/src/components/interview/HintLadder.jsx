export default function HintLadder({ level = 0, onHint }) {
  return (
    <section aria-label="Interview hints" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="font-bold text-slate-950">Hint ladder</h2>
      <p className="mt-1 text-xs leading-5 text-slate-600">Use a hint when you need a prompt to continue.</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[1, 2, 3].map((item) => (
          <span key={item} className={`rounded-lg border p-2 text-center text-xs font-semibold ${item <= level ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-slate-200 text-slate-400'}`}>
            Level {item}
          </span>
        ))}
      </div>
      <button type="button" onClick={onHint} disabled={level >= 3} className="mt-3 min-h-10 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">Request hint</button>
    </section>
  )
}
