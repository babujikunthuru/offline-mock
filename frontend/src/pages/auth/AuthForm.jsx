import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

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
      setServerError(!registering && error.status === 401
        ? 'Invalid email or password'
        : error.message || 'We could not complete your request. Please try again.')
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

  const title = registering ? 'Create your account' : 'Sign in to TalkReady'

  return (
    <main id="main-content" className="mx-auto max-w-md p-5 sm:py-12">
      <h1 className="text-2xl font-bold text-slate-950">{title}</h1>
      <p className="mt-2 text-slate-700">
        {registering ? 'Create a student account to start practicing.' : 'Use your TalkReady account to continue.'}
      </p>
      <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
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
              className="min-h-11 w-full rounded-lg border border-slate-500 px-3 text-slate-950 focus-visible:outline-2 focus-visible:outline-teal-800"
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
            className="min-h-11 w-full rounded-lg border border-slate-500 px-3 text-slate-950 focus-visible:outline-2 focus-visible:outline-teal-800"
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
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-500 px-3 text-slate-950 focus-visible:outline-2 focus-visible:outline-teal-800"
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
        <div aria-live="assertive" aria-atomic="true">
          {serverError && <p className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900" role="alert">{serverError}</p>}
        </div>
        <button type="submit" disabled={busy} className="min-h-11 w-full rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white hover:bg-teal-900 disabled:cursor-wait disabled:opacity-60">
          {busy ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <p className="mt-5 text-sm text-slate-800">
        {registering ? 'Already have an account? ' : 'New to TalkReady? '}
        <Link className="font-semibold text-teal-900 underline" to={registering ? '/login' : '/register'}>
          {registering ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </main>
  )
}
