import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AudioVisualizer from './AudioVisualizer'

describe('AudioVisualizer', () => {
  let audioContext
  let previousAudioContext
  let canvasContext
  let frameCallback

  beforeEach(() => {
    previousAudioContext = Object.getOwnPropertyDescriptor(window, 'AudioContext')
    canvasContext = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasContext)
    vi.spyOn(performance, 'now').mockReturnValue(200)
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback) => {
      frameCallback = callback
      return 17
    }))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())

    audioContext = {
      state: 'running',
      resume: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      createMediaStreamSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
      createAnalyser: vi.fn(() => ({
        fftSize: 128,
        frequencyBinCount: 64,
        getByteTimeDomainData: (data) => data.fill(192),
        disconnect: vi.fn(),
      })),
    }
    class MockAudioContext {
      constructor() {
        return audioContext
      }
    }
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: MockAudioContext,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    if (previousAudioContext) Object.defineProperty(window, 'AudioContext', previousAudioContext)
    else delete window.AudioContext
  })

  it('renders the live waveform level in dBFS and closes its analyser on unmount', () => {
    const onLevel = vi.fn()
    const stream = {}
    const { unmount } = render(<AudioVisualizer stream={stream} active onLevel={onLevel} />)

    expect(screen.getByRole('meter', { name: 'Microphone input level' })).toHaveAttribute('aria-valuetext', '-6 decibels relative to full scale')
    expect(onLevel).toHaveBeenCalledWith(expect.closeTo(-6.0206, 2))
    expect(canvasContext.lineTo).toHaveBeenCalled()
    expect(frameCallback).toEqual(expect.any(Function))

    unmount()
    expect(window.cancelAnimationFrame).toHaveBeenCalledWith(17)
    expect(audioContext.close).toHaveBeenCalledOnce()
  })
})
