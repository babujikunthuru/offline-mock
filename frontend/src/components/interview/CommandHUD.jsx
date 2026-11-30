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
    <section aria-label="Interview commands" className="rounded-card border border-slate-200 bg-white p-4">
      <h2 className="font-bold">Controls</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {commands.map((item) => (
          <button key={item.command} type="button" onClick={() => onCommand(item.command)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">
            {item.label}
          </button>
        ))}
      </div>
    </section>
  )
}
