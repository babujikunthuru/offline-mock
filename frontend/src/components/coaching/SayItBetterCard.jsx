export default function SayItBetterCard({ answer, improvedAnswer, onRetry }) {
  return (
    <section className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-bold text-slate-800">Your answer</h3>
          <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{answer || 'No answer was recorded.'}</p>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-bold text-teal-900">Say it better</h3>
          <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{improvedAnswer || 'No suggested rewrite is available.'}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 min-h-10 rounded-xl bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
      >
        Retry question
      </button>
    </section>
  )
}
