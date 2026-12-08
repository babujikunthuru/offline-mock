class VadPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.inputSampleRate = sampleRate
    this.resamplePhase = 0
    this.accumulator = new Float32Array(320)
    this.accumulatorOffset = 0
    this.enabled = true
    this.speechActive = false
    this.noiseFloor = 0.01
    this.noiseSamples = 0
    this.levelFrames = 0
    this.levelSum = 0
    this.silentFrames = 0
    this.port.onmessage = (event) => {
      if (typeof event.data?.enabled === 'boolean') {
        this.enabled = event.data.enabled
        if (!this.enabled) this.speechActive = false
      }
    }
  }

  process(inputs, outputs) {
    for (const output of outputs) {
      for (const channel of output) channel.fill(0)
    }
    if (!this.enabled) return true
    const input = inputs[0]
    if (!input?.length) return true

    const channel = input[0]
    let sum = 0
    for (let index = 0; index < channel.length; index += 1) {
      sum += channel[index] * channel[index]
    }
    const rms = Math.sqrt(sum / Math.max(1, channel.length))

    if (this.noiseSamples < 30) {
      this.noiseFloor = (this.noiseFloor * this.noiseSamples + rms) / (this.noiseSamples + 1)
      this.noiseSamples += 1
    }
    const startThreshold = Math.max(0.025, this.noiseFloor * 2.2)
    const endThreshold = Math.max(0.018, this.noiseFloor * 1.8)

    this.levelFrames += 1
    this.levelSum += rms
    if (this.levelFrames >= 8) {
      this.port.postMessage({ type: 'level', rms: this.levelSum / this.levelFrames })
      this.levelFrames = 0
      this.levelSum = 0
    }

    if (!this.speechActive && rms >= startThreshold) {
      this.speechActive = true
      this.silentFrames = 0
      this.port.postMessage({ type: 'speech-start' })
    } else if (this.speechActive) {
      if (rms < endThreshold) this.silentFrames += 1
      else this.silentFrames = 0
      if (this.silentFrames >= 12) {
        this.speechActive = false
        this.silentFrames = 0
        this.port.postMessage({ type: 'speech-end' })
      }
    }

    for (let index = 0; index < channel.length; index += 1) {
      this.resamplePhase += 16000
      if (this.resamplePhase < this.inputSampleRate) continue
      this.resamplePhase -= this.inputSampleRate
      this.accumulator[this.accumulatorOffset] = channel[index]
      this.accumulatorOffset += 1
      if (this.accumulatorOffset >= this.accumulator.length) {
        const pcm = new ArrayBuffer(this.accumulator.length * 2)
        const view = new DataView(pcm)
        for (let pcmIndex = 0; pcmIndex < this.accumulator.length; pcmIndex += 1) {
          const value = Math.max(-1, Math.min(1, this.accumulator[pcmIndex]))
          view.setInt16(pcmIndex * 2, value < 0 ? value * 32768 : value * 32767, true)
        }
        this.port.postMessage({ type: 'pcm', buffer: pcm }, [pcm])
        this.accumulatorOffset = 0
      }
    }
    return true
  }
}

registerProcessor('vad-pcm-processor', VadPcmProcessor)
