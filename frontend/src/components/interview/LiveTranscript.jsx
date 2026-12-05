export default function LiveTranscript({ text = '', words = [] }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-slate-950">Response transcript</h2>
        {words.length > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{words.length} words</span>}
      </div>
      <p aria-live="polite" className="mt-3 min-h-12 whitespace-pre-wrap text-sm leading-6 text-slate-700">
        {text || 'Your submitted response will appear here.'}
      </p>
    </section>
  )
}
