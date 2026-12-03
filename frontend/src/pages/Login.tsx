import { useEffect, useState, type SubmitEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { ApiError } from '../api'
import { useAuth } from '../auth'

const SLOW_AFTER_MS = 5000

export default function Login() {
  const { session, login } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [slow, setSlow] = useState(false)

  // Free hosting sleeps when unused, so explain a long wait.
  useEffect(() => {
    if (!sending) return
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [sending])

  if (session) return <Navigate to={location.state?.from ?? '/'} replace />

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setSending(true)
    setError('')
    try {
      await login(email, password)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
      setSending(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm space-y-5 rounded-xl border border-slate-200 bg-white p-8 shadow-sm"
      >
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Clinic Appointments</h1>
          <p className="mt-1 text-sm text-slate-600">Reception sign in</p>
        </div>
        <label className="block text-sm font-medium text-slate-700">
          Email
          <input
            type="email"
            autoComplete="username"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="field mt-1"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field mt-1"
          />
        </label>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <button type="submit" disabled={sending} className="button w-full">
          {sending ? 'Signing in...' : 'Sign in'}
        </button>
        {slow && (
          <p role="status" className="text-sm text-slate-600">
            The server may be waking up. This can take up to a minute.
          </p>
        )}
      </form>
    </main>
  )
}
