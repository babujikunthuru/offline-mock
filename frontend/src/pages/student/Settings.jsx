import { useState } from 'react'
import axiosClient from '../../api/axiosClient'
import { useAuth } from '../../context/AuthContext'

export default function Settings() {
  const { user, refresh } = useAuth()
  const [ramTier, setRamTier] = useState(user?.ramTier || '3GB')
  const [message, setMessage] = useState('')
  const save = async (event) => {
    event.preventDefault()
    try {
      await axiosClient.put('/auth/settings', { ramTier })
      await refresh?.()
      setMessage('Settings saved.')
    } catch (reason) {
      setMessage(reason.message || 'Unable to save settings')
    }
  }
  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <h1 className="text-3xl font-bold text-slate-950">Settings</h1>
      <form onSubmit={save} className="mt-6 rounded-card border border-slate-200 bg-white p-6">
        <label htmlFor="ram-tier" className="block font-semibold">Hardware memory tier</label>
        <select id="ram-tier" value={ramTier} onChange={(event) => setRamTier(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 p-3">
          <option value="3GB">3 GB — Base</option>
          <option value="4-6GB">4–6 GB — Standard</option>
          <option value="8GB+">8 GB+ — High</option>
        </select>
        <button type="submit" className="mt-4 rounded-lg bg-primary-700 px-4 py-2 font-semibold text-white">Save settings</button>
        {message && <p role="status" className="mt-3 text-sm text-slate-700">{message}</p>}
      </form>
    </main>
  )
}
