import { CalendarCheck2 } from 'lucide-react'
import { todayInClinic } from '../time'
import type { Appointment, Doctor } from '../types'
import AppointmentCard from './AppointmentCard'
import BookDialog, { type BookingStart } from './BookDialog'
import Modal from './Modal'

export type Dialog =
  | { kind: 'book'; start: BookingStart }
  | { kind: 'move'; appointment: Appointment }
  | { kind: 'details'; id: number }

type Props = {
  dialog: Dialog | null
  setDialog: (dialog: Dialog | null) => void
  doctors: Doctor[]
  /** The appointments on screen, so details show the latest version after a refresh. */
  appointments: Appointment[]
  now: number
  /** Something changed: reload, and show the message if there is one. */
  onChanged: (message?: string) => void
  onSaved: (appointment: Appointment, moved: boolean) => void
}

/** The booking, rescheduling and details dialogs, shared by the schedule pages. */
export default function AppointmentDialogs(props: Props) {
  const { dialog, setDialog, doctors, appointments, now, onChanged, onSaved } = props
  const opened = dialog?.kind === 'details' ? appointments.find((a) => a.id === dialog.id) : undefined

  return (
    <>
      {opened && (
        <Modal title="Appointment details" icon={<CalendarCheck2 className="size-5" />} onClose={() => setDialog(null)}>
          <AppointmentCard
            appointment={opened}
            now={now}
            onReschedule={() => setDialog({ kind: 'move', appointment: opened })}
            onChanged={(message) => {
              if (message) setDialog(null)
              onChanged(message)
            }}
          />
        </Modal>
      )}
      {(dialog?.kind === 'book' || dialog?.kind === 'move') && (
        <BookDialog
          doctors={doctors}
          initial={dialog.kind === 'move' ? startFrom(dialog.appointment) : dialog.start}
          appointment={dialog.kind === 'move' ? dialog.appointment : undefined}
          onClose={() => setDialog(null)}
          onSaved={(appointment) => {
            setDialog(null)
            onSaved(appointment, dialog.kind === 'move')
          }}
        />
      )}
    </>
  )
}

function startFrom(appointment: Appointment): BookingStart {
  const start = new Date(appointment.start_at)
  return {
    date: todayInClinic(start),
    duration: (Date.parse(appointment.end_at) - start.getTime()) / 60_000,
    startAt: appointment.start_at,
  }
}
