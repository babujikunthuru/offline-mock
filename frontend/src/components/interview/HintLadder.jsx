import { memo } from 'react'

const LEVELS = [
  { label: 'Nudge', text: 'A small nudge to get started.' },
  { label: 'Clue', text: 'A more specific clue.' },
  { label: 'Answer', text: 'A complete answer hint.' },
]

function HintLadder({ hintLevel = 0, hints = [], onRequestHint }) {
  const currentLevel = Math.min(3, Math.max(0, Number(hintLevel) || 0))

  return (
    <section className="rounded-2xl border border-violet-200 bg-violet-50/60 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-900">Hint ladder</h2>
        <span className="text-xs font-medium text-violet-800">Level {currentLevel} of 3</span>
      </div>
      <ol className="space-y-2">
        {LEVELS.map((level, index) => {
          const number = index + 1
          const unlocked = number <= currentLevel
          const requestable = number === currentLevel + 1 && currentLevel < 3
          const text = hints[index]

          return (
            <li key={level.label} className="rounded-xl bg-white px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-800">{number}. {level.label}</span>
                {requestable && (
                  <button
                    type="button"
                    onClick={() => onRequestHint?.()}
                    className="rounded-lg px-3 py-1 text-xs font-semibold text-violet-800 hover:bg-violet-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-700"
                  >
                    Show hint
                  </button>
                )}
              </div>
              {unlocked && (
                <p className="mt-1 text-sm text-slate-600">{text || (number === currentLevel ? 'Hint received.' : level.text)}</p>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export default memo(HintLadder)

