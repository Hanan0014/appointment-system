import { Clock, FileText, Stethoscope } from 'lucide-react'
import { formatClinicTime } from '../time'
import type { Appointment, Doctor } from '../types'
import Avatar from './Avatar'
import { STATUS } from './status'

type Props = {
  appointments: Appointment[]
  doctors: Doctor[]
  onOpen: (appointment: Appointment) => void
}

/** The day's appointments as cards, earliest first. Opening one shows its actions. */
export default function AppointmentList({ appointments, doctors, onOpen }: Props) {
  const sorted = [...appointments].sort(
    (a, b) => a.start_at.localeCompare(b.start_at) || a.doctor_name.localeCompare(b.doctor_name),
  )
  const specialty = (id: number) => doctors.find((d) => d.id === id)?.specialty

  return (
    <ul aria-label="Appointments" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {sorted.map((appointment) => {
        const status = STATUS[appointment.status]
        const cancelled = appointment.status === 'cancelled'
        const minutes = (Date.parse(appointment.end_at) - Date.parse(appointment.start_at)) / 60_000
        return (
          <li key={appointment.id}>
            <button
              type="button"
              aria-label={`${formatClinicTime(appointment.start_at)} ${appointment.patient_name} with ${appointment.doctor_name}, ${status.label}`}
              onClick={() => onOpen(appointment)}
              className={`card flex h-full w-full cursor-pointer gap-4 p-4 text-left hover:border-brand hover:shadow-md ${cancelled ? 'opacity-75' : ''}`}
            >
              <div className={`w-24 shrink-0 whitespace-nowrap border-r border-line pr-3 ${cancelled ? 'line-through' : ''}`}>
                <p className="text-lg font-bold leading-tight">{formatClinicTime(appointment.start_at)}</p>
                <p className="text-xs text-muted">to {formatClinicTime(appointment.end_at)}</p>
                <p className="mt-1 flex items-center gap-1 text-xs text-muted">
                  <Clock aria-hidden className="size-3" />
                  {minutes} min
                </p>
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex min-w-0 items-center gap-2 font-semibold">
                    <Avatar name={appointment.patient_name} size="sm" />
                    <span className="wrap-anywhere">{appointment.patient_name}</span>
                  </p>
                  <span className={`tag shrink-0 ${status.tag}`}>{status.label}</span>
                </div>
                <p className="flex items-center gap-1.5 text-sm text-muted">
                  <Stethoscope aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">
                    {appointment.doctor_name}
                    {specialty(appointment.doctor_id) && `, ${specialty(appointment.doctor_id)}`}
                  </span>
                </p>
                <p className="flex items-center gap-1.5 text-sm text-muted">
                  <FileText aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">{appointment.reason}</span>
                </p>
              </div>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
