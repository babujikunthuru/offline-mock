import { memo, useEffect, useState } from 'react'

const COMMAND_GROUPS = [
  { title: 'Interview', commands: ['Repeat', 'Hint', 'Skip'] },
  { title: 'Pacing', commands: ['Slower', 'Faster', 'Pause', 'Resume'] },
  { title: 'Finish answer', commands: ['“I’m done”', '“That’s all”'] },
]

function CommandHUD({ lastCommand }) {
  const [flash, setFlash] = useState(false)

  useEffect(() => {
    if (!lastCommand) return undefined
    setFlash(true)
    const timeout = window.setTimeout(() => setFlash(false), 900)
    return () => window.clearTimeout(timeout)
  }, [lastCommand])

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold text-slate-900">Voice commands</h2>
        {lastCommand && (
          <span className={`rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-900 transition ${flash ? 'scale-105' : ''}`}>
            {lastCommand}
          </span>
        )}
      </div>
      <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 sm:grid-cols-3">
        {COMMAND_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="mb-1 font-semibold text-slate-700">{group.title}</p>
            <p>{group.commands.join(' · ')}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

export default memo(CommandHUD)

