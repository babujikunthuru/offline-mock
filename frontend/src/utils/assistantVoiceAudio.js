const OUTPUT_SAMPLE_RATE = 24000

export function pcm16Base64ToFloat32(base64) {
  const binary = window.atob(base64)
  const sampleCount = Math.floor(binary.length / 2)
  const samples = new Float32Array(sampleCount)
  for (let index = 0; index < sampleCount; index += 1) {
    const low = binary.charCodeAt(index * 2)
    const high = binary.charCodeAt(index * 2 + 1)
    let value = (high << 8) | low
    if (value >= 0x8000) value -= 0x10000
    samples[index] = value < 0 ? value / 32768 : value / 32767
  }
  return samples
}

export function createAssistantAudioPlayer() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  if (!AudioContextClass) {
    const error = new Error('Web Audio playback is not supported in this browser.')
    error.name = 'UnsupportedAudioWorkletError'
    throw error
  }
  let audioContext
  try {
    audioContext = new AudioContextClass({ sampleRate: OUTPUT_SAMPLE_RATE })
  } catch {
    const error = new Error('Web Audio playback is not supported in this browser.')
    error.name = 'UnsupportedAudioWorkletError'
    throw error
  }
  audioContext.resume().catch(() => {})
  let scheduledUntil = audioContext.currentTime
  const sources = new Set()

  return {
    async play(base64) {
      if (audioContext.state === 'suspended') await audioContext.resume()
      const samples = pcm16Base64ToFloat32(base64)
      if (!samples.length) return
      const buffer = audioContext.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE)
      buffer.copyToChannel(samples, 0)
      const source = audioContext.createBufferSource()
      source.buffer = buffer
      source.connect(audioContext.destination)
      const startAt = Math.max(audioContext.currentTime + 0.015, scheduledUntil)
      source.start(startAt)
      scheduledUntil = startAt + buffer.duration
      sources.add(source)
      await new Promise((resolve) => {
        source.onended = () => {
          sources.delete(source)
          resolve()
        }
      })
    },
    interrupt() {
      sources.forEach((source) => {
        try { source.stop() } catch { /* already ended */ }
      })
      sources.clear()
      scheduledUntil = audioContext.currentTime
    },
    async close() {
      this.interrupt()
      if (audioContext.state !== 'closed') await audioContext.close()
    },
  }
}
