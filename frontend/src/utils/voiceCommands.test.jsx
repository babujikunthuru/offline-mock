import { describe, expect, it } from 'vitest'
import { matchVoiceCommand } from './voiceCommands'

describe('matchVoiceCommand', () => {
  it('matches supported commands and fuzzy typos', () => {
    expect(matchVoiceCommand('SKIP!')).toEqual({
      type: 'command',
      command: 'skip',
      phrase: 'skip',
    })
    expect(matchVoiceCommand('say that agin').command).toBe('repeat')
    expect(matchVoiceCommand("I'm done").command).toBe('end-turn')
    expect(matchVoiceCommand('stop interview').command).toBe('confirm-stop')
  })

  it('never treats utterances of four or more words as commands', () => {
    expect(matchVoiceCommand('I would skip the index for small tables')).toEqual({
      type: 'answer',
      text: 'i would skip the index for small tables',
    })
  })
})
