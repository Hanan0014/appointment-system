import { ArrowLeft, CalendarPlus, ChevronLeft, ChevronRight, Stethoscope } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { api, ApiError } from '../api'
import AppointmentDialogs, { type Dialog } from '../components/AppointmentDialogs'
import Avatar from '../components/Avatar'
import DaySchedule, { type ScheduleColumn } from '../components/DaySchedule'
import { useToast } from '../components/Toast'
import WeekHoursEditor from '../components/WeekHoursEditor'
import { describeDay, describeWeek } from '../hours'
import { addDays, clinicMinutes, formatClinicDate, formatClinicTime, formatDay, isDate, mondayOf, todayInClinic } from '../time'
import type { Appointment, Doctor, HoursBlock } from '../types'

type Week = { key: string; doctors: Doctor[]; hours: HoursBlock[]; days: Appointment[][]; now: number }

/** One doctor's week, a day per column, with their working hours below. */
export default function DoctorSchedule() {
  const doctorId = Number(useParams().doctorId)
  const [params, setParams] = useSearchParams()
  const today = todayInClinic()
  const asked = params.get('week') ?? ''
  const monday = mondayOf(isDate(asked) ? asked : today)
  const dates = Array.from({ length: 7 }, (_, n) => addDays(monday, n))
  const key = `${doctorId} ${monday}`
  const toast = useToast()
  const { hash } = useLocation()

  const [week, setWeek] = useState<Week | null>(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [dialog, setDialog] = useState<Dialog | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      const doctors = await api<Doctor[]>('/doctors', { signal })
      if (!doctors.some((d) => d.id === doctorId)) {
        // An old or mistyped address. Say so, rather than show the server's error.
        setWeek({ key: `${doctorId} ${monday}`, doctors, hours: [], days: [], now: Date.now() })
        return
      }
      const [hours, ...days] = await Promise.all([
        api<HoursBlock[]>(`/doctors/${doctorId}/working-hours`, { signal }),
        ...Array.from({ length: 7 }, (_, n) =>
          api<Appointment[]>(`/appointments?date=${addDays(monday, n)}&doctor_id=${doctorId}`, { signal }),
        ),
      ])
      setWeek({ key: `${doctorId} ${monday}`, doctors, hours, days, now: Date.now() })
      setError('')
    }
    load().catch((e) => e instanceof ApiError && setError(e.message))
    return () => controller.abort()
  }, [doctorId, monday, reload])

  // A new doctor arrives here to add hours, so scroll to them once the page has loaded.
  const loaded = Boolean(week)
  useEffect(() => {
    if (loaded && hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [loaded, hash])

  const refresh = () => setReload((n) => n + 1)
  const current = week?.key === key ? week : null
  const doctor = current?.doctors.find((d) => d.id === doctorId)
  const nowMinutes = current ? clinicMinutes(new Date(current.now).toISOString()) : null

  if (current && !doctor) {
    return (
      <div className="card space-y-3 p-8 text-center">
        <p className="text-lg font-semibold">This doctor was not found.</p>
        <Link to="/doctors" className="link">
          Back to all doctors
        </Link>
      </div>
    )
  }

  const columns: ScheduleColumn[] = dates.map((date, n) => {
    const hours = (current?.hours ?? []).filter((b) => b.weekday === n)
    const appointments = current?.days[n] ?? []
    const active = appointments.filter((a) => a.status !== 'cancelled').length
    const working = describeDay(hours)
    return {
      key: date,
      label: formatDay(date),
      header: (
        <>
          <h3 className={`font-semibold ${date === today ? 'text-brand' : ''}`}>
            {formatDay(date).replace(/ \d{4}$/, '')}
            {date === today && <span className="tag ml-2 bg-brand text-white">Today</span>}
          </h3>
          <p className="mt-1 text-xs text-muted">{working ? working : 'Not working'}</p>
          <p className="mt-1">
            <span className="tag bg-brand-soft text-brand-dark">
              {active} {active === 1 ? 'appointment' : 'appointments'}
            </span>
          </p>
        </>
      ),
      doctorId,
      date,
      bookLabel: `on ${formatDay(date)}`,
      hours,
      appointments,
      canBook: Boolean(doctor?.active) && date >= today,
      nowMinutes: date === today ? nowMinutes : null,
    }
  })

  function saved(appointment: Appointment, moved: boolean) {
    const when = `${formatClinicDate(appointment.start_at)} at ${formatClinicTime(appointment.start_at)}`
    toast(
      `${moved ? 'Moved' : 'Booked'}: ${appointment.patient_name} with ${appointment.doctor_name}, ${when}.` +
        ' Messages recorded for the patient and doctor.',
    )
    setParams({ week: mondayOf(todayInClinic(new Date(appointment.start_at))) }) // show its week
    refresh()
  }

  return (
    <div className="space-y-5">
      <Link to="/doctors" className="link text-sm">
        <ArrowLeft aria-hidden className="size-4" />
        All doctors
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {doctor && <Avatar name={doctor.name} />}
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{doctor?.name ?? 'Doctor'}</h1>
            {doctor && (
              <p className="mt-1 flex flex-wrap gap-2">
                <span className="tag bg-brand-soft text-brand-dark">
                  <Stethoscope aria-hidden className="size-3" />
                  {doctor.specialty}
                </span>
                <span className={`tag ${doctor.active ? 'bg-ok-soft text-[#00401e]' : 'bg-canvas text-muted'}`}>
                  {doctor.active ? 'Active' : 'Inactive'}
                </span>
                {describeWeek(current?.hours ?? []).map((line) => (
                  <span key={line} className="text-sm text-muted">
                    {line}
                  </span>
                ))}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          className="button"
          disabled={!doctor?.active}
          onClick={() =>
            setDialog({ kind: 'book', start: { doctorId, date: monday < today ? today : monday } })
          }
        >
          <CalendarPlus aria-hidden className="size-5" />
          Book with this doctor
        </button>
      </div>

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <button
          type="button"
          aria-label="Previous week"
          className="button-plain"
          onClick={() => setParams({ week: addDays(monday, -7) })}
        >
          <ChevronLeft aria-hidden className="size-4" />
          <span className="hidden sm:inline">Previous week</span>
        </button>
        <h2 className="text-lg font-semibold">
          {formatDay(monday).replace(/^\w+, /, '').replace(/ \d{4}$/, '')} to{' '}
          {formatDay(dates[6]).replace(/^\w+, /, '')}
        </h2>
        <button
          type="button"
          aria-label="Next week"
          className="button-plain"
          onClick={() => setParams({ week: addDays(monday, 7) })}
        >
          <span className="hidden sm:inline">Next week</span>
          <ChevronRight aria-hidden className="size-4" />
        </button>
        {monday !== mondayOf(today) && (
          <button type="button" className="button-plain" onClick={() => setParams({})}>
            This week
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="error">
          {error}{' '}
          <button type="button" className="link" onClick={refresh}>
            Try again
          </button>
        </p>
      )}
      {!current && !error && <p className="text-muted">Loading schedule...</p>}
      {current && doctor && (
        <DaySchedule
          columns={columns}
          onOpen={(appointment) => setDialog({ kind: 'details', id: appointment.id })}
          onBook={(column, minutes, duration) =>
            setDialog({ kind: 'book', start: { doctorId, date: column.date, minutes, duration } })
          }
        />
      )}

      {doctor && (
        <WeekHoursEditor
          doctorId={doctorId}
          onSaved={(hours) => setWeek((w) => w && { ...w, hours })}
        />
      )}

      {current && (
        <AppointmentDialogs
          dialog={dialog}
          setDialog={setDialog}
          doctors={current.doctors}
          appointments={current.days.flat()}
          now={current.now}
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
