import { CalendarClock, CheckCircle2, Clock, FileText, MessageSquare, UserRound, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, ApiError } from '../api'
import { formatClinicDate, formatClinicTime } from '../time'
import type { Appointment } from '../types'
import { STATUS } from './status'

type Props = {
  appointment: Appointment
  now: number
  onReschedule: () => void
  onChanged: (message?: string) => void
}

/** Details of one appointment, with the actions allowed for its status. */
export default function AppointmentCard({ appointment, now, onReschedule, onChanged }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const { id, status, start_at, end_at } = appointment
  const started = now >= Date.parse(start_at)

  async function run(action: 'cancel' | 'complete') {
    setSending(true)
    setError('')
    try {
      await api(`/appointments/${id}/${action}`, { method: 'POST' })
      const done = action === 'cancel' ? 'Cancelled' : 'Completed'
      const note = action === 'cancel' ? ' Messages recorded for the patient and doctor.' : ''
      onChanged(`${done}: ${appointment.patient_name} with ${appointment.doctor_name}.${note}`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
      onChanged() // someone else may have changed it, so show the latest
    }
    setSending(false)
    setConfirming(false)
  }

  const details = [
    { icon: UserRound, text: appointment.patient_name },
    { icon: CalendarClock, text: formatClinicDate(start_at) },
    { icon: Clock, text: `${formatClinicTime(start_at)} to ${formatClinicTime(end_at)}` },
    { icon: FileText, text: appointment.reason },
  ]

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`tag ${STATUS[status].tag}`}>{STATUS[status].label}</span>
        <span className="text-sm text-muted">with {appointment.doctor_name}</span>
      </div>
      <ul className="space-y-2">
        {details.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-start gap-3">
            <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" />
            <span className={`wrap-anywhere ${status === 'cancelled' ? 'line-through' : ''}`}>{text}</span>
          </li>
        ))}
      </ul>
      <Link to={`/messages?appointment=${id}`} className="link text-sm">
        <MessageSquare aria-hidden className="size-4" />
        Messages about this appointment
      </Link>
      {(appointment.booked_by || appointment.changed_by) && (
        <p className="text-sm text-muted">
          {appointment.booked_by && `Booked by ${appointment.booked_by}. `}
          {appointment.changed_by && `Last changed by ${appointment.changed_by}.`}
        </p>
      )}

      {status === 'booked' && !confirming && (
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <button type="button" className="button-plain" disabled={sending} onClick={onReschedule}>
            <CalendarClock aria-hidden className="size-4" />
            Reschedule
          </button>
          {started && (
            <button type="button" className="button-plain" disabled={sending} onClick={() => run('complete')}>
              <CheckCircle2 aria-hidden className="size-4 text-ok" />
              Mark completed
            </button>
          )}
          <button type="button" className="button-plain text-danger" disabled={sending} onClick={() => setConfirming(true)}>
            <XCircle aria-hidden className="size-4" />
            Cancel appointment
          </button>
        </div>
      )}
      {status === 'booked' && confirming && (
        <div className="rounded-lg border border-danger/40 bg-danger-soft p-4">
          <p className="font-semibold">Cancel this appointment?</p>
          <p className="text-sm text-muted">The time becomes free for other patients.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="button-danger" disabled={sending} onClick={() => run('cancel')}>
              Yes, cancel it
            </button>
            <button type="button" className="button-plain" disabled={sending} onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  )
}
