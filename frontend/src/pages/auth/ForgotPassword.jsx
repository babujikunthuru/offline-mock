import { useState } from 'react'
import { Link } from 'react-router-dom'
import axiosClient from '../../api/axiosClient.js'
import AuthShell from '../../components/auth/AuthShell.jsx'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    const normalizedEmail = email.trim()
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError('Enter a valid email address.')
      return
    }

    setBusy(true)
    try {
      await axiosClient.post('/auth/forgot-password', { email: normalizedEmail })
      setSubmitted(true)
    } catch (requestError) {
      setError(requestError.code === 'PASSWORD_RESET_UNAVAILABLE'
        ? 'Password reset email is not configured. Contact the administrator.'
        : requestError.message || 'We could not request a reset link. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell>
        <h1 className="text-3xl font-bold text-slate-950">Forgot your password?</h1>
        <p className="mt-3 text-slate-600">Enter your account email and we’ll send you a password reset link.</p>
        {submitted ? (
          <p className="mt-7 rounded-lg bg-teal-50 p-4 text-sm font-medium text-teal-950" role="status">
            If an account exists for this email, a password reset link has been sent.
          </p>
        ) : (
          <form className="mt-7 space-y-5" onSubmit={submit} noValidate>
            <div>
              <label htmlFor="forgot-email" className="mb-1 block font-semibold">Email</label>
              <input
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
              />
            </div>
            {error && <p className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900" role="alert">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="min-h-12 w-full rounded-xl bg-gradient-to-r from-primary-700 via-primary-600 to-teal-500 px-4 py-3 font-bold text-white disabled:cursor-wait disabled:opacity-60"
            >
              {busy ? 'Please wait…' : 'Send reset link'}
            </button>
          </form>
        )}
        <p className="mt-5 text-sm text-slate-800">
          <Link className="font-semibold text-teal-900 underline" to="/login">Back to sign in</Link>
        </p>
    </AuthShell>
  )
}
