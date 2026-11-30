export default function LiveTranscript({ text = '', words = [] }) {
  return (
    <section className="rounded-card border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-bold text-slate-500">Live transcript</h2>
      <p aria-live="polite" className="mt-3 min-h-12 text-slate-800">{text || 'Waiting for speech or text input…'}</p>
      {words.length > 0 && <p className="mt-2 text-xs text-slate-500">{words.length} spoken words detected</p>}
    </section>
  )
}
