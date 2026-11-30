import { memo, useEffect, useRef, useState } from 'react'

function AudioVisualizer({ stream, active = false, muted = false, onLevel }) {
  const canvasRef = useRef(null)
  const lastLevelUpdateRef = useRef(0)
  const onLevelRef = useRef(onLevel)
  const [decibels, setDecibels] = useState(-60)

  useEffect(() => {
    onLevelRef.current = onLevel
  }, [onLevel])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    const context = canvas.getContext('2d')
    if (!context) return undefined

    let audioContext
    let animationFrame
    let source
    let analyser
    let data
    let stopped = false

    const draw = () => {
      if (stopped) return
      const { width, height } = canvas
      context.clearRect(0, 0, width, height)
      context.fillStyle = '#f1f5f9'
      context.fillRect(0, 0, width, height)

      let rms = 0
      if (analyser && data && active && !muted) {
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (let index = 0; index < data.length; index++) {
          const sample = (data[index] - 128) / 128
          sum += sample * sample
        }
        rms = Math.sqrt(sum / data.length)
      }

      context.beginPath()
      context.lineWidth = 2
      context.strokeStyle = active && !muted ? '#0f766e' : '#64748b'
      for (let index = 0; index < width; index++) {
        const sampleIndex = data?.length ? Math.floor(index * data.length / width) : 0
        const sample = data?.length && active && !muted ? (data[sampleIndex] - 128) / 128 : 0
        const y = height / 2 + sample * height * 0.42
        if (index === 0) context.moveTo(index, y)
        else context.lineTo(index, y)
      }
      context.stroke()

      const now = performance.now()
      if (now - lastLevelUpdateRef.current >= 100) {
        lastLevelUpdateRef.current = now
        const db = rms > 0 ? Math.max(-60, Math.min(0, 20 * Math.log10(rms))) : -60
        setDecibels(Math.round(db))
        onLevelRef.current?.(db)
      }
      animationFrame = requestAnimationFrame(draw)
    }

    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (stream && AudioContextClass) {
      audioContext = new AudioContextClass()
      audioContext.resume().catch(() => {})
      source = audioContext.createMediaStreamSource(stream)
      analyser = audioContext.createAnalyser()
      analyser.fftSize = 128
      data = new Uint8Array(analyser.fftSize)
      source.connect(analyser)
    }

    draw()

    return () => {
      stopped = true
      cancelAnimationFrame(animationFrame)
      source?.disconnect()
      analyser?.disconnect()
      if (audioContext && audioContext.state !== 'closed') audioContext.close()
    }
  }, [active, muted, stream])

  const levelPercent = Math.round(((decibels + 60) / 60) * 100)

  return (
    <div className={`rounded-2xl border p-4 ${active && !muted ? 'border-teal-200 bg-teal-50' : 'border-slate-200 bg-slate-50'}`}>
      <div className="mb-2 flex items-center justify-between text-sm font-medium text-slate-700">
        <span>{muted ? 'Mic locked' : active ? 'Listening' : 'Microphone idle'}</span>
        {active && !muted && <span className="text-xs tabular-nums">{decibels} dBFS</span>}
      </div>
      <canvas ref={canvasRef} width="360" height="48" className="h-12 w-full" aria-hidden="true" />
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
        role="meter"
        aria-label="Microphone input level"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={active && !muted ? levelPercent : 0}
        aria-valuetext={active && !muted ? `${decibels} decibels relative to full scale` : 'Microphone idle'}
      >
        <div className="h-full rounded-full bg-teal-800 transition-[width] duration-100" style={{ width: `${active && !muted ? levelPercent : 0}%` }} />
      </div>
    </div>
  )
}

export default memo(AudioVisualizer)
