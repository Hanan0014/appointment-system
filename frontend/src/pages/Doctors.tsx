import { useEffect, useState, type SubmitEvent } from 'react'
import { api, ApiError } from '../api'
import HoursEditor from '../components/HoursEditor'
import type { Doctor } from '../types'

type Open = { id: number; part: 'details' | 'hours' } | 'new' | null

export default function Doctors() {
  const [doctors, setDoctors] = useState<Doctor[] | null>(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [open, setOpen] = useState<Open>(null)

  useEffect(() => {
    const controller = new AbortController()
    api<Doctor[]>('/doctors', { signal: controller.signal })
      .then((found) => {
        setDoctors(found)
        setError('')
      })
      .catch((e) => e instanceof ApiError && setError(e.message))
    return () => controller.abort()
  }, [reload])

  const close = () => setOpen(null)
  const refresh = () => setReload((n) => n + 1)

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-slate-900">Doctors</h1>
        <button type="button" className="button" onClick={() => setOpen('new')}>
          New doctor
        </button>
      </div>

      {open === 'new' && (
        <section
          aria-label="New doctor"
          className="mt-4 rounded-lg border border-slate-200 bg-white p-4"
        >
          <DoctorForm
            onCancel={close}
            onSaved={(doctor) => {
              refresh()
              setOpen({ id: doctor.id, part: 'hours' }) // without hours nobody can book them
            }}
          />
        </section>
      )}
      {error && (
        <p role="alert" className="error mt-4">
          {error}{' '}
          <button type="button" className="link" onClick={refresh}>
            Try again
          </button>
        </p>
      )}
      {!doctors && !error && <p className="mt-4 text-slate-600">Loading doctors...</p>}
      {doctors?.length === 0 && <p className="mt-4 text-slate-600">No doctors yet.</p>}

      <ul className="mt-4 space-y-3">
        {doctors?.map((doctor) => {
          const part = open !== 'new' && open?.id === doctor.id ? open.part : null
          return (
            <li
              key={doctor.id}
              aria-label={doctor.name}
              className="rounded-lg border border-slate-200 bg-white p-4"
            >
              {part === 'details' ? (
                <DoctorForm
                  doctor={doctor}
                  onCancel={close}
                  onSaved={() => {
                    refresh()
                    close()
                  }}
                />
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0 wrap-anywhere">
                    <p className="font-medium text-slate-900">
                      {doctor.name}
                      {!doctor.active && ' (inactive)'}
                    </p>
                    <p className="text-sm text-slate-600">{doctor.specialty}</p>
                  </div>
                  <div className="flex gap-4 text-sm">
                    <button
                      type="button"
                      className="link"
                      onClick={() => setOpen({ id: doctor.id, part: 'details' })}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="link"
                      onClick={() => setOpen({ id: doctor.id, part: 'hours' })}
                    >
                      Working hours
                    </button>
                  </div>
                </div>
              )}
              {part === 'hours' && <HoursEditor doctorId={doctor.id} onClose={close} />}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

type FormProps = {
  /** Given when editing. */
  doctor?: Doctor
  onSaved: (doctor: Doctor) => void
  onCancel: () => void
}

function DoctorForm({ doctor, onSaved, onCancel }: FormProps) {
  const [name, setName] = useState(doctor?.name ?? '')
  const [specialty, setSpecialty] = useState(doctor?.specialty ?? '')
  const [active, setActive] = useState(doctor?.active ?? true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function save(event: SubmitEvent) {
    event.preventDefault()
    setSending(true)
    setError('')
    try {
      onSaved(
        doctor
          ? await api<Doctor>(`/doctors/${doctor.id}`, {
              method: 'PATCH',
              body: { name, specialty, active },
            })
          : await api<Doctor>('/doctors', { method: 'POST', body: { name, specialty } }),
      )
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
      setSending(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 text-sm">
      <label className="label">
        Name
        <input
          className="field"
          required
          maxLength={200}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="label">
        Specialty
        <input
          className="field"
          required
          maxLength={200}
          value={specialty}
          onChange={(e) => setSpecialty(e.target.value)}
        />
      </label>
      {doctor && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Active (can be booked)
        </label>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="flex items-center gap-4">
        <button type="submit" className="button" disabled={sending}>
          {sending ? 'Saving...' : doctor ? 'Save changes' : 'Add doctor'}
        </button>
        <button type="button" className="link" disabled={sending} onClick={onCancel}>
          Close
        </button>
      </div>
    </form>
  )
}
