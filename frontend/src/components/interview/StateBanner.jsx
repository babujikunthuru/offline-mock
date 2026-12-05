const labels = {
  WARMUP: 'Warm-up',
  ASK: 'Question',
  LISTEN: 'Your turn',
  THINKING: 'Thinking',
  REACT: 'Feedback',
  FOLLOWUP: 'Follow-up',
  HINT: 'Hint',
  NEXT: 'Next question',
  WRAPUP: 'Wrap-up',
  PAUSED: 'Paused',
}

export default function StateBanner({ state = 'WARMUP', questionIndex = 0, totalQuestions = 0, remainingSec = 0 }) {
  const minutes = Math.floor(remainingSec / 60)
  const seconds = String(remainingSec % 60).padStart(2, '0')
  return (
    <section aria-live="polite" aria-atomic="true" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary-300 bg-primary-50 px-4 py-3 text-primary-800">
      <div>
        <p className="text-sm font-bold">{labels[state] || state}</p>
        {totalQuestions > 0 && (
          <p className="mt-1 text-sm">Question {questionIndex || 1} of {totalQuestions}</p>
        )}
      </div>
      {remainingSec > 0 && (
        <p aria-label={`Time remaining ${minutes}:${seconds}`} className="rounded-xl bg-white px-3 py-2 text-sm font-bold tabular-nums">
          {minutes}:{seconds} remaining
        </p>
      )}
    </section>
  )
}
