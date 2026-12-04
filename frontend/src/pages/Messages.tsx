import { AlertTriangle, Info, Mail, RefreshCw, Smartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, ApiError } from '../api'
import PageHeader from '../components/PageHeader'
import { formatClinicDate, formatClinicTime } from '../time'
import type { Message } from '../types'

const EVENTS: Record<Message['event'], { label: string; tag: string }> = {
  booked: { label: 'Booked', tag: 'bg-brand-soft text-brand-dark' },
  rescheduled: { label: 'Rescheduled', tag: 'bg-[#fff4d6] text-[#6b4500]' },
  cancelled: { label: 'Cancelled', tag: 'bg-danger-soft text-[#8a1a12]' },
  welcome: { label: 'Welcome', tag: 'bg-ok-soft text-[#00401e]' },
}

const FILTERS = [
  { value: '', label: 'Everyone' },
  { value: 'patient', label: 'Patients' },
  { value: 'doctor', label: 'Doctors' },
] as const

/** Every automatic message, newest first. */
export default function Messages() {
  const [params, setParams] = useSearchParams()
  const recipient = params.get('recipient') ?? ''
  const appointment = Number(params.get('appointment')) || 0
  const [loaded, setLoaded] = useState<{ key: string; messages: Message[] } | null>(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  const query = new URLSearchParams()
  if (recipient === 'patient' || recipient === 'doctor') query.set('recipient', recipient)
  if (appointment) query.set('appointment_id', String(appointment))
  const key = query.toString()

  useEffect(() => {
    const controller = new AbortController()
    api<Message[]>(`/messages?${key}`, { signal: controller.signal })
      .then((messages) => {
        setLoaded({ key, messages })
        setError('')
      })
      .catch((e) => e instanceof ApiError && setError(e.message))
    return () => controller.abort()
  }, [key, reload])

  const messages = loaded?.key === key ? loaded.messages : null

  function choose(value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set('recipient', value)
    else next.delete('recipient')
    setParams(next)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Messages"
        description="Sent automatically when an appointment is booked, rescheduled or cancelled, and to welcome new patients and doctors."
        action={
          <button type="button" className="button-plain" onClick={() => setReload((n) => n + 1)}>
            <RefreshCw aria-hidden className="size-4" />
            Refresh
          </button>
        }
      />

      <p className="flex items-start gap-3 rounded-xl border border-brand/30 bg-brand-soft p-4 text-sm">
        <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-brand" />
        <span>
          <strong>Demo mode:</strong> messages are recorded here but not sent, because every phone
          number and email in this demo is invented. A real SMS or email service can be connected
          later. Patients get an SMS. Doctors get an email, or an SMS if they have no email.
        </span>
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Show messages to" className="flex rounded-lg border border-line bg-white p-1">
          {FILTERS.map(({ value, label }) => (
            <button
              key={label}
              type="button"
              aria-pressed={recipient === value}
              onClick={() => choose(value)}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-semibold ${
                recipient === value ? 'bg-brand text-white' : 'text-ink hover:bg-canvas'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {appointment > 0 && (
          <p className="flex items-center gap-2 text-sm">
            Showing one appointment.
            <Link to="/messages" className="link">
              Show all messages
            </Link>
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="error">
          {error}{' '}
          <button type="button" className="link" onClick={() => setReload((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
      {!messages && !error && <p className="text-muted">Loading messages...</p>}
      {messages?.length === 0 && <p className="card p-6 text-center text-muted">No messages yet.</p>}

      <ul aria-label="Messages" className="space-y-3">
        {messages?.map((message) => {
          const event = EVENTS[message.event]
          const Icon = message.status === 'no_contact' ? AlertTriangle : message.channel === 'email' ? Mail : Smartphone
          return (
            <li key={message.id} className="card flex gap-4 p-4">
              <span
                className={`grid size-10 shrink-0 place-items-center rounded-full ${
                  message.status === 'no_contact' ? 'bg-danger-soft text-danger' : 'bg-brand-soft text-brand'
                }`}
              >
                <Icon aria-hidden className="size-5" />
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{message.recipient_name}</p>
                  <span className="tag bg-canvas text-muted">
                    {message.recipient_type === 'patient' ? 'Patient' : 'Doctor'}
                  </span>
                  <span className={`tag ${event.tag}`}>{event.label}</span>
                  <span className="ml-auto text-xs text-muted">
                    {formatClinicDate(message.created_at)}, {formatClinicTime(message.created_at)}
                  </span>
                </div>
                <p className="text-sm text-muted">
                  {message.status === 'no_contact'
                    ? 'Not sent: this doctor has no email or phone. Add one on the Doctors page.'
                    : `${message.channel === 'email' ? 'Email' : 'SMS'} to ${message.address}. Demo: not sent.`}
                </p>
                <p className="rounded-lg bg-canvas p-3 text-sm wrap-anywhere">{message.body}</p>
                {message.sent_by && <p className="text-xs text-muted">After a change by {message.sent_by}</p>}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
