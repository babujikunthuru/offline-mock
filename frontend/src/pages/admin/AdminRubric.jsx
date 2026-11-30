import { useEffect, useState } from 'react'
import axiosClient from '../../api/axiosClient'

export default function AdminRubric() {
  const [contentWeight, setContentWeight] = useState(0.6)
  const [deliveryWeight, setDeliveryWeight] = useState(0.4)
  const [aiPackMode, setAiPackMode] = useState('base')
  const [message, setMessage] = useState('')
  useEffect(() => {
    axiosClient.get('/admin/rubric').then((rubric) => {
      setContentWeight(rubric.contentWeight ?? 0.6)
      setDeliveryWeight(rubric.deliveryWeight ?? 0.4)
      setAiPackMode(rubric.aiPackMode || 'base')
    }).catch((reason) => setMessage(reason.message))
  }, [])
  const save = async (event) => {
    event.preventDefault()
    if (Math.abs(Number(contentWeight) + Number(deliveryWeight) - 1) > 0.001) {
      setMessage('Content and delivery weights must sum to 1.')
      return
    }
    try {
      await axiosClient.put('/admin/rubric', {
        contentWeight: Number(contentWeight),
        deliveryWeight: Number(deliveryWeight),
        aiPackMode,
      })
      setMessage('Rubric saved. Changes apply to new sessions.')
    } catch (reason) {
      setMessage(reason.message || 'Unable to save rubric.')
    }
  }
  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="text-3xl font-bold text-slate-950">Manage rubric</h1>
      <form onSubmit={save} className="mt-6 rounded-card border border-slate-200 bg-white p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="font-semibold">Content weight
            <input type="number" min="0" max="1" step="0.01" value={contentWeight} onChange={(event) => setContentWeight(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 p-3" />
          </label>
          <label className="font-semibold">Delivery weight
            <input type="number" min="0" max="1" step="0.01" value={deliveryWeight} onChange={(event) => setDeliveryWeight(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 p-3" />
          </label>
        </div>
        <label className="mt-5 block font-semibold">AI pack mode
          <select value={aiPackMode} onChange={(event) => setAiPackMode(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 p-3">
            <option value="base">Base</option>
            <option value="mid">Mid</option>
            <option value="high">High</option>
          </select>
        </label>
        <button type="submit" className="mt-5 rounded-lg bg-primary-700 px-4 py-2 font-semibold text-white">Save rubric</button>
        {message && <p role="status" className="mt-3 text-sm text-slate-700">{message}</p>}
      </form>
    </main>
  )
}
