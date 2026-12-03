import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, ApiError } from '../api'
import AppointmentCard from '../components/AppointmentCard'
import AssistantBox from '../components/AssistantBox'
import BookDialog, { type BookingStart } from '../components/BookDialog'
import { addDays, formatDay, isDate, todayInClinic } from '../time'
import type { Appointment, Doctor } from '../types'

type Day = { date: string; doctors: Doctor[]; appointments: Appointment[]; now: number }
type Dialog = { kind: 'book'; start: BookingStart } | { kind: 'move'; appointment: Appointment }

export default function DayView() {
  // The date lives in the URL, so reload and the back button work.
  const [params, setParams] = useSearchParams()
  const requested = params.get('date') ?? ''
  const date = isDate(requested) ? requested : todayInClinic()
  const doctorId = Number(params.get('doctor')) || 0

  const [day, setDay] = useState<Day | null>(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [saves, setSaves] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    Promise.all([
      api<Doctor[]>('/doctors', { signal }),
      api<Appointment[]>(`/appointments?date=${date}`, { signal }),
    ])
      .then(([doctors, appointments]) => {
        setDay({ date, doctors, appointments, now: Date.now() })
        setError('')
      })
      .catch((e) => e instanceof ApiError && setError(e.message))
    return () => controller.abort()
  }, [date, reload])

  function show(newDate: string, newDoctor = doctorId) {
    setParams({ date: newDate, ...(newDoctor ? { doctor: String(newDoctor) } : {}) })
  }

  const refresh = () => setReload((n) => n + 1)
  const current = day?.date === date ? day : null // never show one day under another's title
  const columns = current?.doctors.filter(
    (doctor) =>
      (!doctorId || doctor.id === doctorId) &&
      (doctor.active || current.appointments.some((a) => a.doctor_id === doctor.id)),
  )
  const today = todayInClinic()
  const bookingDate = date < today ? today : date

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{formatDay(date)}</h1>
          <p className="text-sm text-slate-600">All times are Melbourne time.</p>
        </div>
        <button
          type="button"
          className="button"
          disabled={!current}
          onClick={() => setDialog({ kind: 'book', start: { doctorId, date: bookingDate } })}
        >
          Book appointment
        </button>
      </div>

      {/* A new key after each booking clears the box, because its times are out of date. */}
      <AssistantBox
        key={saves}
        doctors={day?.doctors ?? []}
        onBook={(start) => setDialog({ kind: 'book', start: { date: bookingDate, ...known(start) } })}
      />

      <div className="mt-4 flex flex-wrap items-end gap-3 text-sm">
        <button type="button" className="button-plain" onClick={() => show(addDays(date, -1))}>
          Previous day
        </button>
        <label className="label">
          Date
          <input
            type="date"
            className="field"
            value={date}
            onChange={(e) => isDate(e.target.value) && show(e.target.value)}
          />
        </label>
        <button type="button" className="button-plain" onClick={() => show(addDays(date, 1))}>
          Next day
        </button>
        {date !== today && (
          <button type="button" className="button-plain" onClick={() => show(today)}>
            Today
          </button>
        )}
        <label className="label">
          Show
          <select
            className="field"
            value={doctorId}
            onChange={(e) => show(date, Number(e.target.value))}
          >
            <option value={0}>All doctors</option>
            {day?.doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className="error mt-6">
          {error}{' '}
          <button type="button" className="link" onClick={refresh}>
            Try again
          </button>
        </p>
      )}
      {!current && !error && <p className="mt-6 text-slate-600">Loading appointments...</p>}
      {columns?.length === 0 && <p className="mt-6 text-slate-600">No doctors to show.</p>}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {current &&
          columns?.map((doctor) => {
            const list = current.appointments.filter((a) => a.doctor_id === doctor.id)
            return (
              <section key={doctor.id} aria-label={doctor.name}>
                <h2 className="font-semibold wrap-anywhere text-slate-900">
                  {doctor.name}
                  {!doctor.active && ' (inactive)'}
                </h2>
                <p className="text-sm text-slate-600">{doctor.specialty}</p>
                <ul className="mt-2 space-y-2">
                  {list.map((appointment) => (
                    <AppointmentCard
                      key={appointment.id}
                      appointment={appointment}
                      now={current.now}
                      onReschedule={() => setDialog({ kind: 'move', appointment })}
                      onChanged={refresh}
                    />
                  ))}
                </ul>
                {list.length === 0 && (
                  <p className="mt-2 rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-600">
                    No appointments
                  </p>
                )}
              </section>
            )
          })}
      </div>

      {dialog && day && (
        <BookDialog
          doctors={day.doctors}
          initial={dialog.kind === 'move' ? startFrom(dialog.appointment) : dialog.start}
          appointment={dialog.kind === 'move' ? dialog.appointment : undefined}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            setDialog(null)
            setSaves((n) => n + 1)
            // Go to the saved day, and drop a filter that would hide it.
            const hidden = doctorId !== 0 && doctorId !== saved.doctor_id
            show(todayInClinic(new Date(saved.start_at)), hidden ? 0 : doctorId)
            refresh()
          }}
        />
      )}
    </>
  )
}

/** Drop undefined values, so they do not replace the defaults. */
function known(start: BookingStart): BookingStart {
  return Object.fromEntries(Object.entries(start).filter(([, value]) => value !== undefined))
}

function startFrom(appointment: Appointment) {
  const start = new Date(appointment.start_at)
  return {
    date: todayInClinic(start),
    duration: (Date.parse(appointment.end_at) - start.getTime()) / 60_000,
    startAt: appointment.start_at,
  }
}
