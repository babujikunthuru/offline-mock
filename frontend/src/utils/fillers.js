export const FILLERS = [
  'I think maybe',
  'you know',
  'basically',
  'actually',
  'kind of',
  'sort of',
  'um',
  'uh',
  'like',
]

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const fillerPattern = new RegExp(
  `(^|[^\\w])(${FILLERS
    .map(escapeRegExp)
    .sort((left, right) => right.length - left.length)
    .join('|')})(?=$|[^\\w])`,
  'gi',
)

export function findFillerMatches(text = '') {
  const matches = []
  fillerPattern.lastIndex = 0

  let match
  while ((match = fillerPattern.exec(String(text))) !== null) {
    const fillerStart = match.index + match[1].length
    matches.push({
      text: match[2],
      start: fillerStart,
      end: fillerStart + match[2].length,
    })
  }

  return matches
}

export function countFillers(text = '') {
  return findFillerMatches(text).length
}
