import { CalendarPlus, CalendarSync } from 'lucide-react'
import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { api, ApiError } from '../api'
import { clinicMinutes, formatClinicTime, formatDay, isDate, todayInClinic } from '../time'
import type { Appointment, Doctor, Patient } from '../types'
import Modal, { closeDialog } from './Modal'
import PatientPicker from './PatientPicker'

const DURATIONS = [15, 30, 45, 60]

export type BookingStart = {
  doctorId?: number
  date?: string
  duration?: number
  /** An exact free time, from the assistant. */
  startAt?: string
  /** A clinic time in minutes after midnight, from a click on the schedule. */
  minutes?: number
  patientQuery?: string
  reason?: string
}

type Props = {
  doctors: Doctor[]
  initial?: BookingStart
  /** Given when an existing appointment is being moved. */
  appointment?: Appointment
  onClose: () => void
  onSaved: (saved: Appointment) => void
}

export default function BookDialog({ doctors, initial = {}, appointment, onClose, onSaved }: Props) {
  const form = useRef<HTMLFormElement>(null)
  const [doctorId, setDoctorId] = useState(appointment?.doctor_id ?? initial.doctorId ?? 0)
  const [date, setDate] = useState(initial.date ?? todayInClinic())
  const [duration, setDuration] = useState(initial.duration ?? 30)
  const [patient, setPatient] = useState<Patient | null>(null)
  const [reason, setReason] = useState(initial.reason ?? '')
  const [startAt, setStartAt] = useState(initial.startAt ?? '')
  // A time clicked on the schedule, chosen once if it turns out to be free.
  const wantedMinutes = useRef(initial.minutes)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  // Remember which request the slots answer, so old slots are never shown for new choices.
  const slotsUrl =
    doctorId && isDate(date)
      ? `/doctors/${doctorId}/availability?date=${date}&duration=${duration}` +
        (appointment ? `&exclude_appointment_id=${appointment.id}` : '')
      : ''
  const [loaded, setLoaded] = useState({ url: '', slots: [] as string[], error: '' })
  const ready = loaded.url === slotsUrl
  const slots = ready ? loaded.slots : []
  const chosen = slots.includes(startAt) ? startAt : ''

  useEffect(() => {
    if (!slotsUrl) return
    const controller = new AbortController()
    api<{ slots: string[] }>(slotsUrl, { signal: controller.signal })
      .then((reply) => {
        setLoaded({ url: slotsUrl, slots: reply.slots, error: '' })
        if (wantedMinutes.current !== undefined) {
          const match = reply.slots.find((slot) => clinicMinutes(slot) === wantedMinutes.current)
          if (match) setStartAt(match)
          wantedMinutes.current = undefined
        }
      })
      .catch((e) => {
        if (e instanceof ApiError) setLoaded({ url: slotsUrl, slots: [], error: e.message })
      })
    return () => controller.abort()
  }, [slotsUrl, reload])

  const canSave = chosen !== '' && !sending && (appointment || (patient && reason.trim()))

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!canSave) return
    setSending(true)
    setError('')
    const time = { start_at: chosen, duration_min: duration }
    try {
      const saved = appointment
        ? await api<Appointment>(`/appointments/${appointment.id}`, { method: 'PATCH', body: time })
        : await api<Appointment>('/appointments', {
            method: 'POST',
            body: { ...time, doctor_id: doctorId, patient_id: patient?.id, reason },
          })
      onSaved(saved)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
      setSending(false)
      if (e instanceof ApiError && e.status === 409) {
        setStartAt('')
        setReload((n) => n + 1) // someone may have taken the slot
      }
    }
  }

  const step = (n: number, text: string) => (
    <span className="mb-1 flex items-center gap-2 text-sm font-semibold">
      <span className="grid size-5 place-items-center rounded-full bg-brand text-xs text-white">{n}</span>
      {text}
    </span>
  )

  return (
    <Modal
      title={appointment ? 'Reschedule appointment' : 'Book appointment'}
      icon={appointment ? <CalendarSync className="size-5" /> : <CalendarPlus className="size-5" />}
      busy={sending}
      onClose={onClose}
    >
      <form ref={form} onSubmit={submit} className="space-y-5 p-6">
        {appointment ? (
          <p className="rounded-lg bg-canvas p-3 text-sm">
            <span className="font-semibold">{appointment.patient_name}</span> with{' '}
            {appointment.doctor_name}
          </p>
        ) : (
          <label className="label">
            {step(1, 'Doctor')}
            <select
              aria-label="Doctor"
              className="field"
              value={doctorId}
              onChange={(e) => setDoctorId(Number(e.target.value))}
            >
              <option value={0}>Choose a doctor</option>
              {doctors
                .filter((doctor) => doctor.active)
                .map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.name}, {doctor.specialty}
                  </option>
                ))}
            </select>
          </label>
        )}

        <div className="grid grid-cols-2 gap-4">
          <label className="label">
            {step(appointment ? 1 : 2, 'Date')}
            <input
              type="date"
              aria-label="Date"
              className="field"
              min={todayInClinic()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="label">
            <span className="mb-1 block text-sm font-semibold">Duration</span>
            <select
              aria-label="Duration"
              className="field"
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
            >
              {DURATIONS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} minutes
                </option>
              ))}
            </select>
          </label>
        </div>
        {/* Spelled out, because 04/12 and 12/04 are easy to mix up. */}
        {isDate(date) && <p className="-mt-2 text-sm font-semibold text-brand-dark">{formatDay(date)}</p>}

        <fieldset>
          <legend>{step(appointment ? 2 : 3, 'Time (Melbourne)')}</legend>
          <div aria-live="polite" className="text-sm text-muted">
            {!slotsUrl && 'Choose a doctor and date to see free times.'}
            {slotsUrl && !ready && 'Loading free times...'}
            {ready && loaded.error && <span className="error block">{loaded.error}</span>}
            {ready && slotsUrl && !loaded.error && slots.length === 0 &&
              'No free times. Try another date, duration or doctor.'}
          </div>
          <div className="mt-1 grid max-h-52 grid-cols-3 gap-2 overflow-y-auto p-1 sm:grid-cols-4">
            {slots.map((slot) => (
              <button
                key={slot}
                type="button"
                aria-pressed={slot === chosen}
                onClick={() => setStartAt(slot)}
                className={`cursor-pointer rounded-lg border px-2 py-1.5 text-sm font-medium ${
                  slot === chosen
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-white hover:border-brand hover:bg-brand-soft'
                }`}
              >
                {formatClinicTime(slot)}
              </button>
            ))}
          </div>
        </fieldset>

        {!appointment && (
          <>
            <fieldset>
              <legend>{step(4, 'Patient')}</legend>
              <PatientPicker
                patient={patient}
                initialQuery={initial.patientQuery ?? ''}
                onPick={setPatient}
              />
            </fieldset>
            <label className="label">
              {step(5, 'Description')}
              {/* Called "reason" in the API and database. */}
              <textarea
                aria-label="Description"
                className="field resize-y"
                rows={2}
                maxLength={200}
                placeholder="What the visit is for, such as a follow-up"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          </>
        )}

        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="flex items-center justify-end gap-3 border-t border-line pt-4">
          <button
            type="button"
            className="button-plain"
            disabled={sending}
            onClick={() => closeDialog(form.current)}
          >
            Close
          </button>
          <button type="submit" className="button" disabled={!canSave}>
            {sending ? 'Saving...' : appointment ? 'Save new time' : 'Book'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
