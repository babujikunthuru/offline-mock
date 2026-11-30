import { useState } from 'react'
import axiosClient from '../../api/axiosClient'

const drills = [
  { type: 'thirty_second', title: '30-Second Answer', description: 'Speak or type for 25–35 seconds and use at least 40 words.' },
  { type: 'no_filler', title: 'No-Filler Challenge', description: 'Speak or type for at least 20 seconds without fillers.' },
  { type: 'pace_control', title: 'Pace Control', description: 'Keep an average speaking pace between 110 and 150 WPM.' },
  { type: 'explain_simply', title: 'Explain It Simply', description: 'Explain an idea in at least 30 words using short, clear language.' },
]

export default function SkillDrills() {
  const [selected, setSelected] = useState(drills[0])
  const [transcript, setTranscript] = useState('')
  const [durationSec, setDurationSec] = useState(30)
  const [wpm, setWpm] = useState(130)
  const [fillerCount, setFillerCount] = useState(0)
  const [result, setResult] = useState(null)
  const submit = async (event) => {
    event.preventDefault()
    const response = await axiosClient.post('/drills/score', {
      drillType: selected.type,
      transcript,
      durationSec,
      wpm,
      fillerCount,
    })
    setResult(response)
  }
  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <h1 className="text-3xl font-bold text-slate-950">Skill drills</h1>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {drills.map((drill) => (
          <button key={drill.type} type="button" onClick={() => { setSelected(drill); setResult(null) }} className={`rounded-card border p-4 text-left ${selected.type === drill.type ? 'border-primary-500 bg-primary-50' : 'border-slate-200 bg-white'}`}>
            <span className="font-bold">{drill.title}</span>
            <span className="mt-1 block text-sm text-slate-600">{drill.description}</span>
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="mt-6 rounded-card border border-slate-200 bg-white p-5">
        <h2 className="text-xl font-bold">{selected.title}</h2>
        <label htmlFor="drill-text" className="mt-4 block text-sm font-semibold">Transcript or typed answer</label>
        <textarea id="drill-text" value={transcript} onChange={(event) => setTranscript(event.target.value)} className="mt-2 min-h-32 w-full rounded-lg border border-slate-300 p-3" />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label>Duration (seconds)<input type="number" min="0" value={durationSec} onChange={(event) => setDurationSec(Number(event.target.value))} className="mt-1 block w-full rounded-lg border border-slate-300 p-2" /></label>
          <label>WPM<input type="number" min="0" value={wpm} onChange={(event) => setWpm(Number(event.target.value))} className="mt-1 block w-full rounded-lg border border-slate-300 p-2" /></label>
          <label>Filler count<input type="number" min="0" value={fillerCount} onChange={(event) => setFillerCount(Number(event.target.value))} className="mt-1 block w-full rounded-lg border border-slate-300 p-2" /></label>
        </div>
        <button type="submit" className="mt-4 rounded-lg bg-primary-700 px-4 py-2 font-semibold text-white">Score drill</button>
      </form>
      {result && <section role="status" className={`mt-5 rounded-card border p-5 ${result.passed ? 'border-success-700 bg-success-50' : 'border-warning-700 bg-warning-50'}`}><p className="font-bold">Score: {result.score}</p><p className="mt-2">{result.feedback}</p></section>}
    </main>
  )
}
