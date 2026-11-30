const COMMANDS = [
  { phrase: 'repeat', command: 'repeat' },
  { phrase: 'say that again', command: 'repeat' },
  { phrase: 'hint', command: 'hint' },
  { phrase: 'help me', command: 'hint' },
  { phrase: 'skip', command: 'skip' },
  { phrase: 'next question', command: 'skip' },
  { phrase: 'slower', command: 'slower' },
  { phrase: 'faster', command: 'faster' },
  { phrase: 'pause', command: 'pause' },
  { phrase: 'resume', command: 'resume' },
  { phrase: "i'm done", command: 'end-turn' },
  { phrase: "that's all", command: 'end-turn' },
  { phrase: 'stop interview', command: 'confirm-stop' },
]

function normalize(text) {
  return text.toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function levenshteinWithinOne(left, right) {
  if (left === right) return true
  if (Math.abs(left.length - right.length) > 1) return false

  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  let current = new Array(right.length + 1)

  for (let i = 1; i <= left.length; i++) {
    current[0] = i
    let rowMinimum = current[0]

    for (let j = 1; j <= right.length; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      )
      rowMinimum = Math.min(rowMinimum, current[j])
    }

    if (rowMinimum > 1) return false
    ;[previous, current] = [current, previous]
  }

  return previous[right.length] <= 1
}

function phraseMatches(inputWords, phraseWords) {
  if (inputWords.length !== phraseWords.length) return false

  return phraseWords.every((phraseWord, index) => {
    const inputWord = inputWords[index]
    return inputWord === phraseWord
      || (phraseWord.length > 4 && levenshteinWithinOne(inputWord, phraseWord))
  })
}

export function matchVoiceCommand(utterance) {
  const normalized = normalize(utterance || '')
  if (!normalized) return { type: 'answer', text: normalized }

  const words = normalized.split(' ')
  if (words.length >= 4) return { type: 'answer', text: normalized }

  const match = COMMANDS.find(({ phrase }) => phraseMatches(words, phrase.split(' ')))
  return match
    ? { type: 'command', command: match.command, phrase: match.phrase }
    : { type: 'answer', text: normalized }
}
