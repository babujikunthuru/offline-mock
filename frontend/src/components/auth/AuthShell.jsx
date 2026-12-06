export default function AuthShell({ children }) {
  return (
    <main id="main-content" className="flex min-h-screen items-center justify-center bg-navy-900 px-4 py-8 sm:px-8 sm:py-12">
      <div className="grid w-full max-w-6xl overflow-hidden rounded-[1.75rem] border border-slate-200 bg-white shadow-2xl shadow-slate-950/25 lg:min-h-[640px] lg:grid-cols-[1.05fr_0.95fr]">
        <aside className="auth-brand-panel relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-navy-900 via-navy-800 to-primary-700 p-8 text-white sm:flex sm:p-10 lg:p-12">
          <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-teal-500/15 blur-3xl" />
          <div className="relative">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-primary-500 to-teal-500 text-sm font-black text-white shadow-lg shadow-primary-900/30">
                OA
              </span>
              <span className="text-lg font-bold tracking-tight">Offline Ai</span>
            </div>
            <p className="mt-12 inline-flex rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-teal-300">
              AI interview coach
            </p>
            <h2 className="mt-5 max-w-lg text-4xl font-bold leading-tight xl:text-5xl">
              Turn preparation into confident answers.
            </h2>
            <p className="mt-5 max-w-md text-base leading-7 text-slate-200">
              Practice with structured interview sessions, rubric-guided feedback, and progress based on your saved work.
            </p>
          </div>
          <div className="relative grid gap-3 sm:grid-cols-3">
            {[
              ['Practice', 'Focused interview sessions'],
              ['Feedback', 'Rubric-guided coaching'],
              ['Progress', 'Your saved history'],
            ].map(([label, detail]) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm">
                <p className="text-sm font-bold text-teal-300">{label}</p>
                <p className="mt-2 text-xs leading-5 text-slate-200">{detail}</p>
              </div>
            ))}
          </div>
        </aside>
        <section className="flex items-center bg-white p-6 sm:p-10 lg:p-14">
          <div className="mx-auto w-full max-w-md">
            <div className="mb-8 flex items-center gap-3 sm:hidden">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-primary-500 to-teal-500 text-sm font-black text-white">
                OA
              </span>
              <span className="text-lg font-bold text-slate-950">Offline Ai</span>
            </div>
            {children}
          </div>
        </section>
      </div>
    </main>
  )
}
