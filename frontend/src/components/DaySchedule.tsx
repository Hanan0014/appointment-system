import { Plus } from 'lucide-react'
import { describeDay } from '../hours'
import { clinicMinutes, formatClinicTime, formatMinutes, toMinutes } from '../time'
import type { Appointment, Doctor, HoursBlock } from '../types'
import Avatar from './Avatar'
import { STATUS } from './status'

const PX_PER_MINUTE = 1.6 // 15 minutes is 24 pixels
const STEP = 15

type Props = {
  doctors: Doctor[]
  appointments: Appointment[]
  /** Each doctor's working hours on this weekday. */
  hours: Record<number, HoursBlock[]>
  /** Minutes after midnight now, if the day shown is today. Earlier times are not offered. */
  nowMinutes: number | null
  isPast: boolean
  onOpen: (appointment: Appointment) => void
  onBook: (doctorId: number, minutes: number, duration: number) => void
}

type Placed = { appointment: Appointment; top: number; height: number; lane: number; lanes: number }

/** A column per doctor, with hours down the side, like a paper appointment book. */
export default function DaySchedule(props: Props) {
  const { doctors, appointments, hours, nowMinutes } = props
  const times = appointments.flatMap((a) => [clinicMinutes(a.start_at), clinicMinutes(a.end_at)])
  const blockTimes = Object.values(hours).flat().flatMap((b) => [toMinutes(b.start_time), toMinutes(b.end_time)])
  const all = [...times, ...blockTimes]
  // Whole hours that cover every working block and appointment, 9 to 5 if there are none.
  const first = all.length ? Math.floor(Math.min(...all) / 60) * 60 : 9 * 60
  const last = all.length ? Math.ceil(Math.max(...all) / 60) * 60 : 17 * 60
  const height = (last - first) * PX_PER_MINUTE
  const y = (minutes: number) => (minutes - first) * PX_PER_MINUTE
  const hourMarks = Array.from({ length: (last - first) / 60 + 1 }, (_, n) => first + n * 60)

  return (
    <div className="card overflow-x-auto">
      <div
        className="grid min-w-full"
        style={{ gridTemplateColumns: `4rem repeat(${doctors.length}, minmax(11rem, 1fr))` }}
      >
        <div className="sticky left-0 z-20 border-b border-line bg-white" />
        {doctors.map((doctor) => {
          const list = appointments.filter((a) => a.doctor_id === doctor.id && a.status !== 'cancelled')
          const today = describeDay(hours[doctor.id] ?? [])
          return (
            <div key={doctor.id} className="border-b border-l border-line p-3">
              <div className="flex items-center gap-2">
                <Avatar name={doctor.name} size="sm" />
                <div className="min-w-0">
                  <h2 className="truncate font-semibold">
                    {doctor.name}
                    {!doctor.active && <span className="font-normal text-muted"> (inactive)</span>}
                  </h2>
                  <p className="truncate text-xs text-muted">{doctor.specialty}</p>
                </div>
              </div>
              <p className="mt-2 text-xs text-muted">{today ? `Working ${today}` : 'Not working today'}</p>
              <p className="mt-1">
                <span className="tag bg-brand-soft text-brand-dark">
                  {list.length} {list.length === 1 ? 'appointment' : 'appointments'}
                </span>
              </p>
            </div>
          )
        })}

        <div aria-hidden className="sticky left-0 z-10 bg-white" style={{ height }}>
          {hourMarks.slice(0, -1).map((minutes) => (
            <span
              key={minutes}
              className={`absolute right-2 text-xs text-muted ${minutes === first ? '' : '-translate-y-2'}`}
              style={{ top: y(minutes) }}
            >
              {formatMinutes(minutes).replace(':00', '')}
            </span>
          ))}
        </div>

        {doctors.map((doctor) => (
          <Column key={doctor.id} {...props} doctor={doctor} first={first} height={height} y={y} hourMarks={hourMarks} nowMinutes={nowMinutes} />
        ))}
      </div>
    </div>
  )
}

type ColumnProps = Props & {
  doctor: Doctor
  first: number
  height: number
  y: (minutes: number) => number
  hourMarks: number[]
}

function Column({ doctor, appointments, hours, nowMinutes, isPast, onOpen, onBook, height, y, hourMarks }: ColumnProps) {
  const own = appointments.filter((a) => a.doctor_id === doctor.id)
  const busy = own
    .filter((a) => a.status !== 'cancelled')
    .map((a) => [clinicMinutes(a.start_at), clinicMinutes(a.end_at)])
  const blocks = (hours[doctor.id] ?? []).map((b) => [toMinutes(b.start_time), toMinutes(b.end_time)])

  // Free quarter hours a receptionist can click. The booking form still checks them.
  const free: { minutes: number; room: number }[] = []
  if (doctor.active && !isPast) {
    for (const [start, end] of blocks) {
      for (let minutes = start; minutes + STEP <= end; minutes += STEP) {
        if (nowMinutes !== null && minutes < nowMinutes) continue
        if (busy.some(([s, e]) => s < minutes + STEP && e > minutes)) continue
        const nextBusy = Math.min(end, ...busy.map(([s]) => s).filter((s) => s >= minutes + STEP))
        free.push({ minutes, room: nextBusy - minutes })
      }
    }
  }

  return (
    <section
      aria-label={doctor.name}
      className="relative border-l border-line bg-[repeating-linear-gradient(135deg,#f7f9fa_0_8px,#eef2f3_8px_16px)]"
      style={{ height }}
    >
      {blocks.map(([start, end]) => (
        <div key={start} aria-hidden className="absolute inset-x-0 bg-white" style={{ top: y(start), height: y(end) - y(start) }} />
      ))}
      {hourMarks.map((minutes) => (
        <div key={minutes} aria-hidden className="absolute inset-x-0 border-t border-line/70" style={{ top: y(minutes) }} />
      ))}
      {free.map(({ minutes, room }) => (
        <button
          key={minutes}
          type="button"
          aria-label={`Book ${formatMinutes(minutes)} with ${doctor.name}`}
          onClick={() => onBook(doctor.id, minutes, room >= 30 ? 30 : 15)}
          className="group absolute inset-x-1 flex cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-semibold text-brand opacity-0 hover:bg-brand-soft hover:opacity-100 focus-visible:opacity-100"
          style={{ top: y(minutes) + 1, height: STEP * PX_PER_MINUTE - 2 }}
        >
          <Plus aria-hidden className="size-3.5" />
          {formatMinutes(minutes)}
        </button>
      ))}
      {place(own, y).map(({ appointment, top, height: tall, lane, lanes }) => {
        const style = STATUS[appointment.status]
        return (
          <button
            key={appointment.id}
            type="button"
            aria-label={`${formatClinicTime(appointment.start_at)} ${appointment.patient_name}, ${style.label}`}
            onClick={() => onOpen(appointment)}
            className={`absolute z-[1] cursor-pointer overflow-hidden rounded-md border-l-4 px-2 py-1 text-left text-xs shadow-sm ${style.block}`}
            style={{
              top: top + 1,
              height: tall - 2,
              left: `calc(${(lane / lanes) * 100}% + 4px)`,
              width: `calc(${100 / lanes}% - 8px)`,
            }}
          >
            <span className="flex justify-between gap-1 font-semibold">
              <span className={appointment.status === 'cancelled' ? 'line-through' : ''}>
                {formatClinicTime(appointment.start_at)}
              </span>
              <span className="font-medium">{style.label}</span>
            </span>
            <span className="block truncate font-medium">{appointment.patient_name}</span>
            {tall >= 60 && <span className="block truncate opacity-80">{appointment.reason}</span>}
          </button>
        )
      })}
      {nowMinutes !== null && (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 z-[2] border-t-2 border-danger" style={{ top: y(nowMinutes) }}>
          <span className="absolute -top-1.5 -left-1 size-3 rounded-full bg-danger" />
        </div>
      )}
    </section>
  )
}

/** Put overlapping appointments side by side, such as a cancelled one and its replacement. */
function place(appointments: Appointment[], y: (minutes: number) => number): Placed[] {
  const sorted = [...appointments].sort((a, b) => a.start_at.localeCompare(b.start_at))
  const placed: Placed[] = []
  let group: Placed[] = []
  let groupEnd = -1
  const laneEnds: number[] = []
  for (const appointment of sorted) {
    const start = clinicMinutes(appointment.start_at)
    const end = clinicMinutes(appointment.end_at)
    if (start >= groupEnd) {
      group.forEach((p) => (p.lanes = laneEnds.length))
      group = []
      laneEnds.length = 0
    }
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = end
    const item = { appointment, top: y(start), height: y(end) - y(start), lane, lanes: 1 }
    group.push(item)
    placed.push(item)
    groupEnd = Math.max(groupEnd, end)
  }
  group.forEach((p) => (p.lanes = laneEnds.length))
  return placed
}
