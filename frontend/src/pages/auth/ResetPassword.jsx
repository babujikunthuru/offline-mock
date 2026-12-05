import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axiosClient from '../../api/axiosClient.js'
import AuthShell from '../../components/auth/AuthShell.jsx'

export default function ResetPassword() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    if (!token) {
      setError('This reset link is invalid or expired. Request a new one.')
      return
    }

    setBusy(true)
    try {
      await axiosClient.post('/auth/reset-password', { token, password })
      setComplete(true)
    } catch (requestError) {
      setError(requestError.message || 'We could not reset your password. Request a new link and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell>
        <h1 className="text-3xl font-bold text-slate-950">Choose a new password</h1>
        {complete ? (
          <>
            <p className="mt-4 rounded-lg bg-teal-50 p-4 text-sm font-medium text-teal-950" role="status">
              Your password has been reset. You can now sign in.
            </p>
            <Link className="mt-5 inline-block font-semibold text-teal-900 underline" to="/login">Go to sign in</Link>
          </>
        ) : (
          <form className="mt-7 space-y-5" onSubmit={submit} noValidate>
            <div>
              <label htmlFor="reset-password" className="mb-1 block font-semibold">New password</label>
              <input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
              />
            </div>
            <div>
              <label htmlFor="reset-confirm-password" className="mb-1 block font-semibold">Confirm new password</label>
              <input
                id="reset-confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
              />
            </div>
            {error && <p className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900" role="alert">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="min-h-12 w-full rounded-xl bg-gradient-to-r from-primary-700 via-primary-600 to-teal-500 px-4 py-3 font-bold text-white disabled:cursor-wait disabled:opacity-60"
            >
              {busy ? 'Please wait…' : 'Reset password'}
            </button>
          </form>
        )}
        <p className="mt-5 text-sm text-slate-800">
          <Link className="font-semibold text-teal-900 underline" to="/login">Back to sign in</Link>
        </p>
    </AuthShell>
  )
}
