import { useState } from 'react'
import axiosClient from '../../api/axiosClient'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'

export default function Settings() {
  const { user, refresh } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const [ramTier, setRamTier] = useState(user?.ramTier || '3GB')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async (event) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setMessage('')
    setError('')
    try {
      await axiosClient.put('/auth/settings', { ramTier })
      await refresh?.()
      setMessage('Settings saved.')
    } catch (reason) {
      setError(reason.message || 'Unable to save settings')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-700">Account preferences</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Settings</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Manage the preferences currently supported by your Offline Ai account.</p>
      </header>

      <section className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(17rem,0.9fr)]">
        <form onSubmit={save} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <p className="text-xs font-bold uppercase tracking-wider text-primary-700">Saved to your account</p>
          <h2 className="mt-1 text-lg font-bold text-slate-950">Hardware preference</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Choose the hardware memory tier you want saved with your account.</p>
          <label htmlFor="ram-tier" className="mb-2 mt-5 block text-sm font-semibold text-slate-950">Hardware memory tier</label>
          <select
            id="ram-tier"
            value={ramTier}
            onChange={(event) => setRamTier(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
          >
            <option value="3GB">3 GB — Base</option>
            <option value="4-6GB">4–6 GB — Standard</option>
            <option value="8GB+">8 GB+ — High</option>
          </select>
          {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}
          {message && <p role="status" className="mt-4 rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm font-medium text-teal-900">{message}</p>}
          <button
            type="submit"
            disabled={saving}
            className="mt-5 min-h-11 rounded-xl bg-gradient-to-r from-primary-700 to-primary-600 px-4 py-2 font-bold text-white shadow-md shadow-primary-700/15 disabled:cursor-wait disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save preference'}
          </button>
        </form>

        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-teal-700">Appearance</p>
            <h2 className="mt-1 text-lg font-bold text-slate-950">Color theme</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Your theme is saved on this device and restored on your next visit.</p>
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
              <span className="text-sm font-semibold capitalize text-slate-800">{theme} mode</span>
              <button
                type="button"
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                onClick={toggleTheme}
                className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-primary-500"
              >
                Switch theme
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-primary-700">Signed in as</p>
            <h2 className="mt-1 text-lg font-bold text-slate-950">{user?.name || 'Offline Ai learner'}</h2>
            <p className="mt-1 break-all text-sm text-slate-600">{user?.email || 'Email unavailable'}</p>
            <p className="mt-3 text-xs capitalize text-slate-600">{user?.role || 'Student'} account</p>
          </section>
        </div>
      </section>
    </main>
  )
}
