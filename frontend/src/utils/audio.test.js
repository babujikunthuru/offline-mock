import { afterEach, describe, expect, it, vi } from 'vitest'
import { startCapture } from './audio'

describe('startCapture', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('connects the PCM worklet to the render graph so microphone processing runs', async () => {
    const track = { stop: vi.fn(), enabled: true }
    const stream = { getTracks: () => [track] }
    const source = { connect: vi.fn(), disconnect: vi.fn() }
    const analyser = { disconnect: vi.fn() }
    let audioContext
    const processor = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      port: { onmessage: null, postMessage: vi.fn() },
    }

    class FakeAudioContext {
      constructor() {
        audioContext = this
        this.audioWorklet = { addModule: vi.fn().mockResolvedValue(undefined) }
        this.destination = {}
        this.state = 'running'
      }

      resume() {
        return Promise.resolve()
      }

      createMediaStreamSource() {
        return source
      }

      createAnalyser() {
        return analyser
      }

      close() {
        this.state = 'closed'
        return Promise.resolve()
      }
    }

    vi.stubGlobal('AudioContext', FakeAudioContext)
    vi.stubGlobal('AudioWorkletNode', class FakeAudioWorkletNode {
      constructor() {
        return processor
      }
    })
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    })

    const capture = await startCapture()

    expect(processor.connect).toHaveBeenCalledWith(audioContext.destination)
    capture.stop()
    expect(track.stop).toHaveBeenCalledOnce()
  })
})
