import { useState } from 'react'
import axiosClient from '../../api/axiosClient'

const drills = [
  {
    type: 'thirty_second',
    title: '30-Second Answer',
    description: 'Reach 40 words and a duration between 25 and 35 seconds.',
    criteria: 'The scorer checks your word count and the duration you enter.',
    duration: true,
  },
  {
    type: 'no_filler',
    title: 'No-Filler Challenge',
    description: 'Speak for at least 20 seconds without filler words.',
    criteria: 'Enter the filler count you observed; the scorer checks that count and duration.',
    duration: true,
    fillerCount: true,
  },
  {
    type: 'pace_control',
    title: 'Pace Control',
    description: 'Aim for an average pace between 110 and 150 words per minute.',
    criteria: 'Enter your measured WPM; the scorer checks the value you provide.',
    wpm: true,
  },
  {
    type: 'explain_simply',
    title: 'Explain It Simply',
    description: 'Use at least 30 words with short, clear language.',
    criteria: 'The scorer checks your response length and average word length.',
  },
]

export default function SkillDrills() {
  const [selected, setSelected] = useState(drills[0])
  const [transcript, setTranscript] = useState('')
  const [durationSec, setDurationSec] = useState('')
  const [wpm, setWpm] = useState('')
  const [fillerCount, setFillerCount] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    if (saving) return
    const payload = {
      drillType: selected.type,
      transcript: transcript.trim(),
    }
    if (!payload.transcript) {
      setError('Enter your response before scoring this drill.')
      return
    }
    if (selected.duration) {
      if (durationSec === '' || !Number.isFinite(Number(durationSec)) || Number(durationSec) < 0) {
        setError('Enter a valid duration in seconds.')
        return
      }
      payload.durationSec = Number(durationSec)
    }
    if (selected.wpm) {
      if (wpm === '' || !Number.isFinite(Number(wpm)) || Number(wpm) < 0) {
        setError('Enter a valid words-per-minute measurement.')
        return
      }
      payload.wpm = Number(wpm)
    }
    if (selected.fillerCount) {
      if (fillerCount === '' || !Number.isInteger(Number(fillerCount)) || Number(fillerCount) < 0) {
        setError('Enter a non-negative whole number for filler words.')
        return
      }
      payload.fillerCount = Number(fillerCount)
    }

    setSaving(true)
    setError('')
    setResult(null)
    try {
      const response = await axiosClient.post('/drills/score', payload)
      setResult(response)
    } catch (reason) {
      setError(reason.message || 'Unable to score this drill. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-700">Short practice exercises</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Skill drills</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Practice concise answers and clear delivery. Results use text and measurements you provide; this page does not analyze audio or run submitted code. Drill scores are per-attempt and are not included in interview reports.
        </p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        {drills.map((drill) => (
          <button
            key={drill.type}
            type="button"
            aria-pressed={selected.type === drill.type}
            onClick={() => {
              setSelected(drill)
              setDurationSec('')
              setWpm('')
              setFillerCount('')
              setResult(null)
              setError('')
            }}
            className={`min-h-28 rounded-2xl border p-5 text-left shadow-sm transition hover:-translate-y-0.5 ${
              selected.type === drill.type
                ? 'border-primary-500 bg-primary-50 ring-2 ring-primary-100'
                : 'border-slate-200 bg-white hover:border-primary-300 hover:shadow-card'
            }`}
          >
            <span className="flex items-center justify-between gap-3">
              <span className="font-bold text-slate-950">{drill.title}</span>
              <span aria-hidden="true" className={`grid h-8 w-8 place-items-center rounded-lg text-sm font-bold ${selected.type === drill.type ? 'bg-white text-primary-700' : 'bg-slate-100 text-slate-600'}`}>↗</span>
            </span>
            <span className="mt-2 block text-sm leading-5 text-slate-600">{drill.description}</span>
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-teal-700">Current exercise</p>
            <h2 className="mt-1 text-xl font-bold text-slate-950">{selected.title}</h2>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">Text-based scoring</span>
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">{selected.criteria}</p>
        <label htmlFor="drill-text" className="mb-2 mt-5 block text-sm font-semibold text-slate-950">Your response</label>
        <textarea
          id="drill-text"
          value={transcript}
          onChange={(event) => {
            setTranscript(event.target.value)
            setResult(null)
          }}
          className="min-h-36 w-full resize-y rounded-xl border border-slate-300 bg-white p-4 text-slate-950 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
          placeholder="Write the answer you would give in an interview..."
        />
        {(selected.duration || selected.wpm || selected.fillerCount) && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {selected.duration && (
              <label htmlFor="drill-duration" className="text-sm font-semibold text-slate-800">
                Duration (seconds)
                <input
                  id="drill-duration"
                  type="number"
                  min="0"
                  step="any"
                  value={durationSec}
                  onChange={(event) => setDurationSec(event.target.value)}
                  className="mt-2 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-950 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
                />
              </label>
            )}
            {selected.wpm && (
              <label htmlFor="drill-wpm" className="text-sm font-semibold text-slate-800">
                Measured words per minute (WPM)
                <input
                  id="drill-wpm"
                  type="number"
                  min="0"
                  step="any"
                  value={wpm}
                  onChange={(event) => setWpm(event.target.value)}
                  className="mt-2 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-950 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
                />
              </label>
            )}
            {selected.fillerCount && (
              <label htmlFor="drill-filler-count" className="text-sm font-semibold text-slate-800">
                Filler words counted
                <input
                  id="drill-filler-count"
                  type="number"
                  min="0"
                  step="1"
                  value={fillerCount}
                  onChange={(event) => setFillerCount(event.target.value)}
                  className="mt-2 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-950 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
                />
              </label>
            )}
          </div>
        )}
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">{error}</p>}
        <button
          type="submit"
          disabled={saving}
          className="mt-5 min-h-11 rounded-xl bg-gradient-to-r from-primary-700 to-primary-600 px-5 py-2.5 font-bold text-white shadow-lg shadow-primary-700/15 transition hover:-translate-y-0.5 disabled:cursor-wait disabled:opacity-50"
        >
          {saving ? 'Scoring...' : 'Score drill'}
        </button>
      </form>
      {result && (
        <section
          aria-label="Drill result"
          role="status"
          className={`rounded-2xl border p-5 sm:p-6 ${result.passed ? 'border-success-700 bg-success-50' : 'border-warning-700 bg-warning-50'}`}
        >
          <p className="text-xs font-bold uppercase tracking-wider">Result</p>
          <p className="mt-2 text-2xl font-bold">Score: {Number.isFinite(result.score) ? `${result.score}%` : 'Not available'}</p>
          <p className="mt-2 text-sm leading-6">{result.feedback}</p>
          <p className="mt-3 text-xs">This result is based on the exercise criteria shown above.</p>
        </section>
      )}
    </main>
  )
}
