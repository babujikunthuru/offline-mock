import { describe, expect, it } from 'vitest'
import { countFillers, findFillerMatches } from './fillers'

describe('filler detection', () => {
  it('matches filler phrases case-insensitively and only as whole words', () => {
    expect(countFillers('Um, I think maybe this is basically useful; liking it is different.')).toBe(3)
  })

  it('does not let regex characters in transcript text affect highlighting', () => {
    const matches = findFillerMatches('a+b (like) c? [you know] {uh}')
    expect(matches.map((match) => match.text.toLowerCase())).toEqual(['like', 'you know', 'uh'])
  })
})
