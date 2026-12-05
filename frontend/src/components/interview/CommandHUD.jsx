export default function CommandHUD({ onCommand, paused }) {
  const commands = paused
    ? [{ label: 'Resume', command: 'resume' }, { label: 'Stop', command: 'stop' }]
    : [
        { label: 'Repeat', command: 'repeat' },
        { label: 'Hint', command: 'hint' },
        { label: 'Skip', command: 'skip' },
        { label: 'Pause', command: 'pause' },
        { label: 'Stop', command: 'stop' },
      ]
  return (
    <section aria-label="Interview commands" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="font-bold text-slate-950">Controls</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {commands.map((item) => (
          <button
            key={item.command}
            type="button"
            onClick={() => onCommand(item.command)}
            className={`min-h-10 rounded-lg border px-3 py-2 text-sm font-semibold ${
              item.command === 'stop'
                ? 'border-red-200 text-red-800 hover:bg-red-50'
                : 'border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </section>
  )
}
