class VadPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super()

    this.targetSampleRate = 16000
    this.inputRatio = sampleRate / this.targetSampleRate
    this.inputPosition = 0
    this.pcmChunkSize = 1600
    this.pcmSamples = new Int16Array(this.pcmChunkSize)
    this.pcmBufferPool = [
      new Int16Array(this.pcmChunkSize),
      new Int16Array(this.pcmChunkSize),
      new Int16Array(this.pcmChunkSize),
    ]
    this.pcmOffset = 0
    this.pcmMessage = { type: 'pcm', buffer: null }
    this.speechStartMessage = { type: 'speech-start', level: 0 }
    this.speechEndMessage = { type: 'speech-end', level: 0 }
    this.levelMessage = { type: 'level', rms: 0, noiseFloor: 0 }

    this.calibrating = true
    this.calibrationSamples = 0
    this.calibrationFrames = 0
    this.calibrationRms = 0
    this.noiseFloor = 0.01
    this.speechThreshold = 0.035
    this.silenceThreshold = 0.025

    this.frameCount = 0
    this.frameSum = 0
    this.frameSampleCount = 0
    this.lastLevel = 0
    this.speech = false
    this.speechFrames = 0
    this.silenceFrames = 0
    this.enabled = true

    this.port.onmessage = (event) => {
      if (event.data?.type === 'recycle' && event.data.buffer instanceof ArrayBuffer) {
        const recycled = new Int16Array(event.data.buffer)
        if (this.pcmSamples === null) this.pcmSamples = recycled
        else this.pcmBufferPool.push(recycled)
      } else if (event.data && typeof event.data.enabled === 'boolean') {
        this.enabled = event.data.enabled
        if (!this.enabled) {
          this.speech = false
          this.speechFrames = 0
          this.silenceFrames = 0
        }
      }
    }
  }

  resampleChannel(channel) {
    while (this.inputPosition < channel.length) {
      const position = this.inputPosition
      const lowerIndex = Math.floor(position)
      const upperIndex = Math.min(lowerIndex + 1, channel.length - 1)
      const fraction = position - lowerIndex

      if (lowerIndex < channel.length) {
        const sample = lowerIndex === upperIndex
          ? channel[lowerIndex]
          : channel[lowerIndex] * (1 - fraction) + channel[upperIndex] * fraction

        if (this.enabled && this.pcmSamples) {
          this.pcmSamples[this.pcmOffset++] = Math.max(-32768, Math.min(32767, sample * 32768))
        }
        if (this.enabled) {
          this.frameSum += sample * sample
          this.frameSampleCount++
        }

        if (this.pcmSamples && this.pcmOffset === this.pcmChunkSize) {
          const completedBuffer = this.pcmSamples.buffer
          this.pcmMessage.buffer = completedBuffer
          this.port.postMessage(this.pcmMessage, [completedBuffer])
          this.pcmSamples = this.pcmBufferPool.pop() || null
          this.pcmOffset = 0
        }
      }

      this.inputPosition += this.inputRatio
    }

    this.inputPosition -= channel.length
  }

  updateVad() {
    if (this.frameSampleCount === 0) return

    const rms = Math.sqrt(this.frameSum / this.frameSampleCount)
    this.lastLevel = rms
    this.frameCount++

    if (this.calibrating) {
      this.calibrationRms += rms
      this.calibrationFrames++
      this.calibrationSamples += this.frameSampleCount

      if (this.calibrationSamples >= this.targetSampleRate * 0.5) {
        this.noiseFloor = Math.max(0.002, this.calibrationRms / this.calibrationFrames)
        this.speechThreshold = Math.max(0.025, this.noiseFloor * 2.2)
        this.silenceThreshold = Math.max(0.018, this.noiseFloor * 1.6)
        this.calibrating = false
      }
    }

    if (rms >= this.speechThreshold) {
      this.speechFrames++
      this.silenceFrames = 0
      if (!this.speech && this.speechFrames >= 3) {
        this.speech = true
        this.speechStartMessage.level = rms
        this.port.postMessage(this.speechStartMessage)
      }
    } else if (rms <= this.silenceThreshold) {
      this.silenceFrames++
      this.speechFrames = 0
      if (this.speech && this.silenceFrames >= 3) {
        this.speech = false
        this.speechEndMessage.level = rms
        this.port.postMessage(this.speechEndMessage)
      }
    } else {
      this.speechFrames = 0
      this.silenceFrames = 0
    }

    if (this.frameCount % 2 === 0) {
      this.levelMessage.rms = rms
      this.levelMessage.noiseFloor = this.noiseFloor
      this.port.postMessage(this.levelMessage)
    }

    this.frameSum = 0
    this.frameSampleCount = 0
  }

  process(inputs, outputs) {
    const input = inputs[0]
    const output = outputs[0]

    if (input && output) {
      for (let index = 0; index < input.length; index++) {
        if (output[index]) output[index].set(input[index])
      }
    }

    if (!input || !input[0]) return true

    const channel = input.length > 1
      ? input[0]
      : input[0]

    this.resampleChannel(channel)
    this.updateVad()

    return true
  }
}

registerProcessor('vad-pcm-processor', VadPcmProcessor)
