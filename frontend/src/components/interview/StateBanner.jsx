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
    <section aria-live="polite" aria-atomic="true" className="rounded-lg bg-primary-50 px-4 py-3 text-primary-800">
      <p className="text-sm font-medium">{labels[state] || state}</p>
      {totalQuestions > 0 && (
        <p className="mt-1 text-sm">Question {questionIndex || 1} of {totalQuestions}</p>
      )}
      {remainingSec > 0 && (
        <p aria-label={`Time remaining ${minutes}:${seconds}`} className="mt-1 text-sm">
          Time remaining {minutes}:{seconds}
        </p>
      )}
    </section>
  )
}
