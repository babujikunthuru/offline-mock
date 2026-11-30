import { findFillerMatches } from '../../utils/fillers'

export default function FillerHighlighter({ text = '' }) {
  const transcript = String(text)
  const matches = findFillerMatches(transcript)
  if (matches.length === 0) return <span>{transcript || 'No transcript available.'}</span>

  const segments = []
  let cursor = 0

  matches.forEach((match, index) => {
    if (match.start > cursor) {
      segments.push(<span key={`text-${index}`}>{transcript.slice(cursor, match.start)}</span>)
    }
    segments.push(
      <mark key={`filler-${index}`} className="rounded bg-amber-200 px-0.5 text-amber-950">
        {transcript.slice(match.start, match.end)}
      </mark>,
    )
    cursor = match.end
  })

  if (cursor < transcript.length) {
    segments.push(<span key="text-tail">{transcript.slice(cursor)}</span>)
  }

  return <>{segments}</>
}
