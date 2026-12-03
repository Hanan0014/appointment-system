import { useState } from 'react'
import { api, ApiError } from '../api'
import { formatClinicTime } from '../time'
import type { Appointment } from '../types'

const badge = {
  booked: 'bg-teal-100 text-teal-900',
  completed: 'bg-slate-200 text-slate-800',
  cancelled: 'bg-slate-100 text-slate-600',
}

type Props = {
  appointment: Appointment
  now: number
  onReschedule: () => void
  onChanged: () => void
}

export default function AppointmentCard({ appointment, now, onReschedule, onChanged }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const { id, status, start_at, end_at } = appointment
  const cancelled = status === 'cancelled'

  async function run(action: 'cancel' | 'complete') {
    setSending(true)
    setError('')
    try {
      await api(`/appointments/${id}/${action}`, { method: 'POST' })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
    }
    setSending(false)
    setConfirming(false)
    onChanged() // after an error too, because someone else may have changed it
  }

  return (
    <li
      className={`rounded-lg border border-slate-200 p-3 text-sm ${cancelled ? 'bg-slate-50 text-slate-600' : 'bg-white'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={`font-medium ${cancelled ? 'line-through' : 'text-slate-900'}`}>
          {formatClinicTime(start_at)} to {formatClinicTime(end_at)}
        </p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge[status]}`}>
          {status}
        </span>
      </div>
      <p className="mt-1 wrap-anywhere">{appointment.patient_name}</p>
      <p className="wrap-anywhere text-slate-600">{appointment.reason}</p>

      {status === 'booked' && !confirming && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <button type="button" className="link" disabled={sending} onClick={onReschedule}>
            Reschedule
          </button>
          <button
            type="button"
            className="link"
            disabled={sending}
            onClick={() => setConfirming(true)}
          >
            Cancel
          </button>
          {now >= Date.parse(start_at) && (
            <button
              type="button"
              className="link"
              disabled={sending}
              onClick={() => run('complete')}
            >
              Mark completed
            </button>
          )}
        </div>
      )}
      {status === 'booked' && confirming && (
        <div className="mt-2 rounded-md bg-red-50 p-2">
          <p className="text-red-900">Cancel this appointment?</p>
          <div className="mt-1 flex gap-4">
            <button
              type="button"
              className="link text-red-800"
              disabled={sending}
              onClick={() => run('cancel')}
            >
              Yes, cancel it
            </button>
            <button
              type="button"
              className="link"
              disabled={sending}
              onClick={() => setConfirming(false)}
            >
              Keep it
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="error mt-2">
          {error}
        </p>
      )}
    </li>
  )
}
