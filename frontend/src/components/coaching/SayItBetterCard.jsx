export default function SayItBetterCard({ answer = '', suggestion = '' }) {
  return (
    <section className="grid gap-4 rounded-card border border-slate-200 bg-white p-5 sm:grid-cols-2">
      <div><h2 className="font-bold">Your answer</h2><p className="mt-2 text-sm text-slate-700">{answer || 'No answer text available.'}</p></div>
      <div><h2 className="font-bold text-primary-700">Say it better</h2><p className="mt-2 text-sm text-slate-700">{suggestion || 'A stronger model answer will appear here after scoring.'}</p></div>
    </section>
  )
}
