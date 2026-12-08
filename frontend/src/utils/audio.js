export class UnsupportedAudioWorkletError extends Error {
  constructor(message = 'AudioWorklet is not supported by this browser.') {
    super(message)
    this.name = 'UnsupportedAudioWorkletError'
  }
}

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value))

export async function startCapture({
  onPcm,
  onLevel,
  onSpeechStart,
  onSpeechEnd,
  onInitialSilence,
  silenceEndMs = 1500,
} = {}) {
  if (!window.AudioContext && !window.webkitAudioContext) {
    throw new UnsupportedAudioWorkletError('This browser has no Web Audio support.')
  }

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    throw new UnsupportedAudioWorkletError('Microphone access is not supported by this browser.')
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  })

  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  const audioContext = new AudioContextClass()

  try {
    await audioContext.resume()
    if (!audioContext.audioWorklet || typeof AudioWorkletNode === 'undefined') {
      throw new UnsupportedAudioWorkletError()
    }
    await audioContext.audioWorklet.addModule('/audio-worklets/vad-pcm-processor.js')

    const source = audioContext.createMediaStreamSource(stream)
    const processor = new AudioWorkletNode(audioContext, 'vad-pcm-processor')
    const analyser = audioContext.createAnalyser()
    analyser.fftSize = 256

    source.connect(analyser)
    source.connect(processor)
    processor.connect(audioContext.destination)

    let enabled = true
    let speechStarted = false
    let speechEndSent = false
    let silenceEndTimer = null
    let initialSilenceTimer = null
    let stopped = false
    let silenceLimit = clamp(silenceEndMs, 1500, 2000)
    const recycleMessage = { type: 'recycle', buffer: null }

    const resetTurn = () => {
      speechStarted = false
      speechEndSent = false
      if (silenceEndTimer) {
        window.clearTimeout(silenceEndTimer)
        silenceEndTimer = null
      }
      processor.port.postMessage({ enabled: true })
    }

    processor.port.onmessage = (event) => {
      if (stopped || !enabled) return

      const message = event.data
      if (message.type === 'pcm') {
        const pcm = message.buffer.slice(0)
        recycleMessage.buffer = message.buffer
        processor.port.postMessage(recycleMessage, [message.buffer])
        if (typeof onPcm === 'function') {
          onPcm(pcm)
        }
      } else if (message.type === 'level') {
        if (typeof onLevel === 'function') {
          onLevel(message.rms)
        }
      } else if (message.type === 'speech-start') {
        if (!speechStarted) {
          speechStarted = true
          speechEndSent = false
          if (initialSilenceTimer) {
            window.clearTimeout(initialSilenceTimer)
            initialSilenceTimer = null
          }
          if (typeof onSpeechStart === 'function') onSpeechStart()
        }
        if (silenceEndTimer) {
          window.clearTimeout(silenceEndTimer)
          silenceEndTimer = null
        }
      } else if (message.type === 'speech-end') {
        if (speechStarted && !speechEndSent) {
          if (silenceEndTimer) window.clearTimeout(silenceEndTimer)
          silenceEndTimer = window.setTimeout(() => {
            if (stopped || !enabled || !speechStarted || speechEndSent) return
            speechEndSent = true
            try {
              if (typeof onSpeechEnd === 'function') onSpeechEnd()
            } finally {
              resetTurn()
            }
          }, silenceLimit)
        }
      }
    }

    if (typeof onInitialSilence === 'function') {
      initialSilenceTimer = window.setTimeout(() => {
        if (!stopped && enabled && !speechStarted) {
          onInitialSilence()
        }
      }, 6000)
    }

    const stop = () => {
      if (stopped) return
      stopped = true
      enabled = false

      if (silenceEndTimer) window.clearTimeout(silenceEndTimer)
      if (initialSilenceTimer) window.clearTimeout(initialSilenceTimer)

      processor.port.postMessage({ enabled: false })
      processor.port.onmessage = null
      processor.disconnect()
      source.disconnect(analyser)
      source.disconnect(processor)
      analyser.disconnect()
      stream.getTracks().forEach((track) => track.stop())

      if (audioContext.state !== 'closed') {
        audioContext.close().catch(() => {})
      }
    }

    return {
      stream,
      stop,
      setSilenceEndMs(milliseconds) {
        silenceLimit = clamp(milliseconds, 1500, 2000)
      },
      setEnabled(nextEnabled) {
        enabled = Boolean(nextEnabled)
        stream.getTracks().forEach((track) => {
          track.enabled = enabled
        })
        processor.port.postMessage({ enabled })

        if (enabled) {
          resetTurn()
          if (typeof onInitialSilence === 'function' && !speechStarted && !initialSilenceTimer) {
            initialSilenceTimer = window.setTimeout(() => {
              if (!stopped && enabled && !speechStarted) onInitialSilence()
            }, 6000)
          }
          audioContext.resume().catch(() => {})
        } else {
          if (silenceEndTimer) window.clearTimeout(silenceEndTimer)
          silenceEndTimer = null
          if (initialSilenceTimer) window.clearTimeout(initialSilenceTimer)
          initialSilenceTimer = null
        }
      },
    }
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop())
    if (audioContext.state !== 'closed') await audioContext.close()
    throw error
  }
}
