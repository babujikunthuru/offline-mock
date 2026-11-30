import { memo } from 'react'

const STATE_DETAILS = {
  WARMUP: { label: 'Getting ready', icon: '✦', tone: 'amber' },
  ASK: { label: 'Question', icon: '?', tone: 'blue' },
  LISTEN: { label: 'Your turn', icon: '●', tone: 'green' },
  THINKING: { label: 'Thinking', icon: '…', tone: 'violet' },
  REACT: { label: 'Feedback', icon: '✦', tone: 'amber' },
  FOLLOWUP: { label: 'Follow-up', icon: '↳', tone: 'blue' },
  HINT: { label: 'Hint', icon: '◎', tone: 'violet' },
  NEXT: { label: 'Next question', icon: '→', tone: 'blue' },
  WRAPUP: { label: 'Wrapping up', icon: '✓', tone: 'green' },
}

const TONE_CLASSES = {
  amber: 'border-amber-200 bg-amber-50 text-amber-950',
  blue: 'border-blue-200 bg-blue-50 text-blue-950',
  green: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  violet: 'border-violet-200 bg-violet-50 text-violet-950',
}

function formatTime(seconds) {
  const safeSeconds = Math.max(0, Number(seconds) || 0)
  const minutes = Math.floor(safeSeconds / 60)
  const remainder = safeSeconds % 60
  return `${minutes}:${String(remainder).padStart(2, '0')}`
}

function StateBanner({ state, questionIndex, totalQuestions, remainingSec }) {
  const details = STATE_DETAILS[state] || { label: 'Interview', icon: '•', tone: 'blue' }

  return (
    <section
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${TONE_CLASSES[details.tone]}`}
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-white/80 text-lg" aria-hidden="true">
          {details.icon}
        </span>
        <div>
          <p className="text-sm font-bold">{details.label}</p>
          {totalQuestions > 0 && (
            <p className="text-xs opacity-80">Question {questionIndex || 1} of {totalQuestions}</p>
          )}
        </div>
      </div>
      <p className="font-mono text-lg font-semibold tabular-nums" aria-label={`Time remaining ${formatTime(remainingSec)}`}>
        {formatTime(remainingSec)}
      </p>
    </section>
  )
}

export default memo(StateBanner)

