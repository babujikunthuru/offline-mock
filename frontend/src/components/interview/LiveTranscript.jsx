import { memo, useEffect, useRef } from 'react'

function LiveTranscript({ transcript }) {
  const contentRef = useRef(null)
  const partial = transcript?.partial || ''
  const finalText = transcript?.final || ''

  useEffect(() => {
    contentRef.current?.scrollTo({ top: contentRef.current.scrollHeight, behavior: 'smooth' })
  }, [partial, finalText])

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4" aria-label="Live transcript">
      <h2 className="mb-2 text-sm font-semibold text-slate-800">Live transcript</h2>
      <div ref={contentRef} className="max-h-40 min-h-16 overflow-y-auto text-sm leading-6 text-slate-800" aria-live="polite">
        {finalText && <span>{finalText} </span>}
        {partial && <span className="text-slate-500">{partial}</span>}
        {!finalText && !partial && <span className="text-slate-500">Your speech will appear here.</span>}
      </div>
    </section>
  )
}

export default memo(LiveTranscript)
