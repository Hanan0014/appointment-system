import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { api, ApiError } from '../api'
import { formatClinicTime, formatDay, isDate, todayInClinic } from '../time'
import type { Appointment, Doctor, Patient } from '../types'
import PatientPicker from './PatientPicker'

const DURATIONS = [15, 30, 45, 60]

export type BookingStart = {
  doctorId?: number
  date?: string
  duration?: number
  startAt?: string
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
  const dialog = useRef<HTMLDialogElement>(null)
  const [doctorId, setDoctorId] = useState(appointment?.doctor_id ?? initial.doctorId ?? 0)
  const [date, setDate] = useState(initial.date ?? todayInClinic())
  const [duration, setDuration] = useState(initial.duration ?? 30)
  const [patient, setPatient] = useState<Patient | null>(null)
  const [reason, setReason] = useState(initial.reason ?? '')
  const [startAt, setStartAt] = useState(initial.startAt ?? '')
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

  useEffect(() => dialog.current?.showModal(), [])

  useEffect(() => {
    if (!slotsUrl) return
    const controller = new AbortController()
    api<{ slots: string[] }>(slotsUrl, { signal: controller.signal })
      .then((reply) => setLoaded({ url: slotsUrl, slots: reply.slots, error: '' }))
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

  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={(e) => sending && e.preventDefault()}
      onClose={onClose}
      className="m-auto w-full max-w-lg rounded-xl p-0 backdrop:bg-slate-900/50"
    >
      <form onSubmit={submit} className="space-y-4 p-6">
        <h2 id="dialog-title" className="text-lg font-semibold text-slate-900">
          {appointment ? 'Reschedule appointment' : 'Book appointment'}
        </h2>

        {appointment ? (
          <p className="text-sm">
            {appointment.patient_name} with {appointment.doctor_name}
          </p>
        ) : (
          <label className="label">
            Doctor
            <select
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
            Date
            <input
              type="date"
              className="field"
              min={todayInClinic()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="label">
            Duration
            <select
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
        {isDate(date) && <p className="text-sm font-medium text-slate-900">{formatDay(date)}</p>}

        <fieldset>
          <legend className="label">Time (Melbourne)</legend>
          <div aria-live="polite" className="mt-1 text-sm text-slate-600">
            {!slotsUrl && 'Choose a doctor and date to see free times.'}
            {slotsUrl && !ready && 'Loading free times...'}
            {ready && loaded.error && <span className="error block">{loaded.error}</span>}
            {ready && slotsUrl && !loaded.error && slots.length === 0 &&
              'No free times. Try another date, duration or doctor.'}
          </div>
          <div className="mt-1 flex max-h-56 flex-wrap gap-2 overflow-y-auto p-1">
            {slots.map((slot) => (
              <button
                key={slot}
                type="button"
                aria-pressed={slot === chosen}
                onClick={() => setStartAt(slot)}
                className={`cursor-pointer rounded-md border px-2.5 py-1 text-sm ${
                  slot === chosen
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-300 hover:bg-slate-100'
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
              <legend className="label mb-1">Patient</legend>
              <PatientPicker
                patient={patient}
                initialQuery={initial.patientQuery ?? ''}
                onPick={setPatient}
              />
            </fieldset>
            <label className="label">
              Reason
              <input
                className="field"
                maxLength={200}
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
        <div className="flex items-center justify-end gap-4">
          <button
            type="button"
            className="link"
            disabled={sending}
            onClick={() => dialog.current?.close()}
          >
            Close
          </button>
          <button type="submit" className="button" disabled={!canSave}>
            {sending ? 'Saving...' : appointment ? 'Save new time' : 'Book'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
