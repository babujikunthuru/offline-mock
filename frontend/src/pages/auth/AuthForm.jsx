import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import AuthShell from '../../components/auth/AuthShell.jsx'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validate({ name, email, password }, registering) {
  const errors = {}
  if (registering && !name.trim()) errors.name = 'Enter your name.'
  if (!email.trim()) errors.email = 'Enter your email address.'
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address.'
  if (!password) errors.password = 'Enter your password.'
  else if (password.length < 8) errors.password = 'Password must be at least 8 characters.'
  return errors
}

export default function AuthForm({ mode }) {
  const registering = mode === 'register'
  const navigate = useNavigate()
  const { login, register } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setServerError('')
    const errors = validate({ name, email, password }, registering)
    setFieldErrors(errors)
    const firstInvalidField = Object.keys(errors)[0]
    if (firstInvalidField) {
      document.getElementById(`auth-${firstInvalidField}`)?.focus()
      return
    }

    setBusy(true)
    try {
      const credentials = registering
        ? { name: name.trim(), email: email.trim(), password }
        : { email: email.trim(), password }
      const user = registering ? await register(credentials) : await login(credentials)
      if (registering && user.role !== 'student') {
        throw new Error('Registration did not create a student account. Please contact support.')
      }
      navigate(registering || user.role === 'student' ? '/student/dashboard' : '/admin/dashboard', { replace: true })
    } catch (error) {
      if (!registering && error.status === 401) {
        setServerError('Invalid email or password')
      } else if (error.status === 502 || error.code === 'NETWORK_ERROR') {
        setServerError('Unable to reach the Offline Ai API. Start the backend on port 5000 and check VITE_API_URL or VITE_API_PROXY_TARGET.')
      } else {
        setServerError(error.message || 'We could not complete your request. Please try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  function updateField(field, value) {
    const setters = { name: setName, email: setEmail, password: setPassword }
    setters[field](value)
    if (fieldErrors[field]) {
      setFieldErrors((current) => ({ ...current, [field]: '' }))
    }
  }

  const title = registering ? 'Create your account' : 'Sign in to Offline Ai'

  return (
    <AuthShell>
      <h1 className="text-3xl font-bold text-slate-950">{title}</h1>
      <p className="mt-3 text-slate-600">
        {registering ? 'Create a student account to start practicing.' : 'Use your Offline Ai account to continue.'}
      </p>
      <form className="mt-7 space-y-5" onSubmit={submit} noValidate>
        {registering && (
          <div>
            <label htmlFor="auth-name" className="mb-1 block font-semibold">Name</label>
            <input
              id="auth-name"
              name="name"
              autoComplete="name"
              required
              value={name}
              onChange={(event) => updateField('name', event.target.value)}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'auth-name-error' : undefined}
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
            />
            {fieldErrors.name && <p id="auth-name-error" className="mt-1 text-sm font-medium text-red-800">{fieldErrors.name}</p>}
          </div>
        )}
        <div>
          <label htmlFor="auth-email" className="mb-1 block font-semibold">Email</label>
          <input
            id="auth-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => updateField('email', event.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
          />
          {fieldErrors.email && <p id="auth-email-error" className="mt-1 text-sm font-medium text-red-800">{fieldErrors.email}</p>}
        </div>
        <div>
          <label htmlFor="auth-password" className="mb-1 block font-semibold">Password</label>
          <div className="flex gap-2">
            <input
              id="auth-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={registering ? 'new-password' : 'current-password'}
              required
              minLength={8}
              value={password}
              onChange={(event) => updateField('password', event.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'auth-password-error' : undefined}
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="min-h-11 rounded-lg border border-slate-500 px-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {fieldErrors.password && <p id="auth-password-error" className="mt-1 text-sm font-medium text-red-800">{fieldErrors.password}</p>}
        </div>
        {!registering && (
          <p className="-mt-3 text-right text-sm">
            <Link className="font-semibold text-teal-900 underline" to="/forgot-password">Forgot password?</Link>
          </p>
        )}
        <div aria-live="assertive" aria-atomic="true">
          {serverError && <p className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900" role="alert">{serverError}</p>}
        </div>
        <button type="submit" disabled={busy} className="min-h-12 w-full rounded-xl bg-gradient-to-r from-primary-700 via-primary-600 to-teal-500 px-4 py-3 font-bold text-white shadow-lg shadow-primary-700/20 hover:-translate-y-0.5 hover:from-primary-800 hover:to-teal-600 disabled:cursor-wait disabled:opacity-60">
          {busy ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <p className="mt-5 text-sm text-slate-800">
        {registering ? 'Already have an account? ' : 'New to Offline Ai? '}
        <Link className="font-semibold text-teal-900 underline" to={registering ? '/login' : '/register'}>
          {registering ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </AuthShell>
  )
}
