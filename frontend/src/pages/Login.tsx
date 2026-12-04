import { CalendarCheck, HeartPulse, ShieldCheck, Sparkles } from 'lucide-react'
import { useEffect, useState, type SubmitEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { ApiError } from '../api'
import { useAuth } from '../auth'

const SLOW_AFTER_MS = 5000

const features = [
  { icon: CalendarCheck, text: 'See every doctor’s day and free times at a glance' },
  { icon: ShieldCheck, text: 'Double-bookings are blocked before they happen' },
  { icon: Sparkles, text: 'Type or say a request, then check and confirm it' },
]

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
    <div className="grid min-h-dvh lg:grid-cols-2">
      <section className="flex flex-col justify-between gap-10 bg-brand bg-gradient-to-br from-brand to-brand-dark p-8 text-white sm:p-12">
        <p className="flex items-center gap-2 text-lg font-bold">
          <HeartPulse aria-hidden className="size-7" />
          Clinic Appointments
        </p>
        <div className="max-w-md">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            The reception desk, in one calm view.
          </h1>
          <ul className="mt-8 space-y-4">
            {features.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-white/90">
                <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-white/75">All times are Melbourne time. Demo data only.</p>
      </section>

      <main className="grid place-items-center p-6">
        <form onSubmit={submit} className="card w-full max-w-sm space-y-5 p-8">
          <div>
            <h2 className="text-2xl font-bold">Sign in</h2>
            <p className="mt-1 text-muted">Reception staff only</p>
          </div>
          <label className="label">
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
          <label className="label">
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
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button type="submit" disabled={sending} className="button w-full py-2.5">
            {sending ? 'Signing in...' : 'Sign in'}
          </button>
          {slow && (
            <p role="status" className="text-sm text-muted">
              The server may be waking up. This can take up to a minute.
            </p>
          )}
          <div className="rounded-lg bg-brand-soft p-3 text-sm">
            <p className="font-semibold">Demo account</p>
            <p className="text-muted">reception@clinic.test / demo1234</p>
          </div>
        </form>
      </main>
    </div>
  )
}
