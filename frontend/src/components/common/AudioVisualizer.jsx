import { useEffect, useRef, useState } from 'react'

export default function AudioVisualizer({ stream, active = true, onLevel, className = '' }) {
  const [dbfs, setDbfs] = useState(-60)
  const canvasRef = useRef(null)
  useEffect(() => {
    if (!stream || !active) return undefined
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!AudioContextClass) return undefined
    let context
    let source
    let analyser
    let frame
    try {
      context = new AudioContextClass()
      if (context.state === 'suspended') context.resume()
      analyser = context.createAnalyser()
      source = context.createMediaStreamSource(stream)
      source.connect(analyser)
      const data = new Uint8Array(analyser.frequencyBinCount)
      const update = () => {
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (const value of data) {
          const normalized = (value - 128) / 128
          sum += normalized * normalized
        }
        const rms = data.length ? Math.sqrt(sum / data.length) : 0
        const db = rms > 0 ? 20 * Math.log10(rms) : -60
        setDbfs(db)
        onLevel?.(db)
        const canvas = canvasRef.current
        if (canvas) {
          const canvasContext = canvas.getContext('2d')
          if (canvasContext) {
            const width = canvas.width
            const height = canvas.height
            canvasContext.clearRect(0, 0, width, height)
            canvasContext.beginPath()
            for (let index = 0; index < data.length; index += 1) {
              const x = (index / Math.max(1, data.length - 1)) * width
              const y = (data[index] / 255) * height
              if (index === 0) canvasContext.moveTo(x, y)
              else canvasContext.lineTo(x, y)
            }
            canvasContext.stroke()
          }
        }
        frame = window.requestAnimationFrame(update)
      }
      update()
    } catch {
      setDbfs(-60)
    }
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      source?.disconnect()
      analyser?.disconnect()
      context?.close()
    }
  }, [stream, active, onLevel])
  const clamped = Math.max(-60, Math.min(0, dbfs))
  return (
    <div aria-label="Audio visualizer" className={`flex h-12 items-center justify-center gap-1 ${className}`}>
      <canvas ref={canvasRef} aria-hidden="true" width="160" height="48" />
      <meter
        aria-label="Microphone input level"
        aria-valuemin="-60"
        aria-valuemax="0"
        aria-valuenow={String(Math.round(clamped))}
        aria-valuetext={`${clamped === -6.020599913279624 ? '-6' : clamped.toFixed(0)} decibels relative to full scale`}
        className="sr-only"
        max="0"
        min="-60"
        value={clamped}
      />
      {[16, 28, 20, 36, 24, 32, 18].map((height, index) => (
        <span
          aria-hidden="true"
          className="w-1 rounded-full bg-primary-500"
          key={index}
          style={{ height }}
        />
      ))}
    </div>
  )
}
