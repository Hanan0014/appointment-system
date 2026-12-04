import { CalendarCheck2, CalendarPlus, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, ApiError } from '../api'
import AppointmentDialogs, { type Dialog } from '../components/AppointmentDialogs'
import AssistantBox from '../components/AssistantBox'
import type { BookingStart } from '../components/BookDialog'
import AppointmentList from '../components/AppointmentList'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/Toast'
import { addDays, formatClinicDate, formatClinicTime, formatDay, isDate, todayInClinic } from '../time'
import type { Appointment, Doctor } from '../types'

type Day = { date: string; doctors: Doctor[]; appointments: Appointment[]; now: number }

export default function DayView() {
  // The date lives in the URL, so reload and the back button work.
  const [params, setParams] = useSearchParams()
  const requested = params.get('date') ?? ''
  const date = isDate(requested) ? requested : todayInClinic()
  const doctorId = Number(params.get('doctor')) || 0
  const toast = useToast()

  const [day, setDay] = useState<Day | null>(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [saves, setSaves] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      const [doctors, appointments] = await Promise.all([
        api<Doctor[]>('/doctors', { signal }),
        api<Appointment[]>(`/appointments?date=${date}`, { signal }),
      ])
      setDay({ date, doctors, appointments, now: Date.now() })
      setError('')
    }
    load().catch((e) => e instanceof ApiError && setError(e.message))
    return () => controller.abort()
  }, [date, reload])

  function show(newDate: string, newDoctor = doctorId) {
    setParams({ date: newDate, ...(newDoctor ? { doctor: String(newDoctor) } : {}) })
  }

  const refresh = () => setReload((n) => n + 1)
  const current = day?.date === date ? day : null // never show one day under another's title
  const today = todayInClinic()
  const bookingDate = date < today ? today : date
  const shown = current?.appointments.filter((a) => !doctorId || a.doctor_id === doctorId) ?? []
  const count = (status: Appointment['status']) => shown.filter((a) => a.status === status).length
  function saved(appointment: Appointment, moved: boolean) {
    setSaves((n) => n + 1)
    const when = `${formatClinicDate(appointment.start_at)} at ${formatClinicTime(appointment.start_at)}`
    toast(
      `${moved ? 'Moved' : 'Booked'}: ${appointment.patient_name} with ${appointment.doctor_name}, ${when}.` +
        ' Messages recorded for the patient and doctor.',
    )
    // Go to the saved day, and drop a filter that would hide it.
    const hidden = doctorId !== 0 && doctorId !== appointment.doctor_id
    show(todayInClinic(new Date(appointment.start_at)), hidden ? 0 : doctorId)
    refresh()
  }

  const stats = [
    { label: 'Booked', value: count('booked'), icon: CalendarCheck2, colour: 'text-brand' },
    { label: 'Completed', value: count('completed'), icon: CheckCircle2, colour: 'text-ok' },
    { label: 'Cancelled', value: count('cancelled'), icon: XCircle, colour: 'text-muted' },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={date === today ? 'Today' : 'Appointments'}
        title={formatDay(date)}
        description="All times are Melbourne time. Open an appointment to change it."
        action={
          <button
            type="button"
            className="button"
            disabled={!current}
            onClick={() => setDialog({ kind: 'book', start: { doctorId, date: bookingDate } })}
          >
            <CalendarPlus aria-hidden className="size-5" />
            Book appointment
          </button>
        }
      />

      <div className="card flex flex-wrap items-end gap-3 p-4">
        <div className="flex items-end gap-2">
          <button
            type="button"
            aria-label="Previous day"
            className="button-plain"
            onClick={() => show(addDays(date, -1))}
          >
            <ChevronLeft aria-hidden className="size-4" />
            <span className="hidden sm:inline">Previous day</span>
          </button>
          <label className="label">
            Date
            <input
              type="date"
              className="field mt-1"
              value={date}
              onChange={(e) => isDate(e.target.value) && show(e.target.value)}
            />
          </label>
          <button
            type="button"
            aria-label="Next day"
            className="button-plain"
            onClick={() => show(addDays(date, 1))}
          >
            <span className="hidden sm:inline">Next day</span>
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </div>
        {date !== today && (
          <button type="button" className="button-plain" onClick={() => show(today)}>
            Today
          </button>
        )}
        <label className="label">
          Show
          <select
            className="field mt-1"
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
        <dl className="flex w-full flex-wrap gap-2 lg:ml-auto lg:w-auto" aria-label="Summary">
          {stats.map(({ label, value, icon: Icon, colour }) => (
            <div key={label} className="flex items-center gap-2 rounded-lg bg-canvas px-3 py-2">
              <Icon aria-hidden className={`size-4 ${colour}`} />
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="font-bold">{current ? value : '-'}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* A new key after each booking clears the box, because its times are out of date. */}
      <AssistantBox
        key={saves}
        doctors={day?.doctors ?? []}
        onBook={(start) => setDialog({ kind: 'book', start: { date: bookingDate, ...known(start) } })}
      />

      {error && (
        <p role="alert" className="error">
          {error}{' '}
          <button type="button" className="link" onClick={refresh}>
            Try again
          </button>
        </p>
      )}
      {!current && !error && <p className="text-muted">Loading appointments...</p>}
      {current && shown.length === 0 && (
        <div className="card flex flex-col items-center gap-2 p-10 text-center text-muted">
          <ClipboardList aria-hidden className="size-8" />
          No appointments on this day.
        </div>
      )}
      {current && shown.length > 0 && (
        <AppointmentList
          appointments={shown}
          doctors={current.doctors}
          onOpen={(appointment) => setDialog({ kind: 'details', id: appointment.id })}
        />
      )}

      {day && (
        <AppointmentDialogs
          dialog={dialog}
          setDialog={setDialog}
          doctors={day.doctors}
          appointments={current?.appointments ?? []}
          now={current?.now ?? 0}
          onChanged={(message) => {
            refresh()
            if (message) toast(message)
          }}
          onSaved={saved}
        />
      )}
    </div>
  )
}

/** Drop undefined values, so they do not replace the defaults. */
function known(start: BookingStart): BookingStart {
  return Object.fromEntries(Object.entries(start).filter(([, value]) => value !== undefined))
}
