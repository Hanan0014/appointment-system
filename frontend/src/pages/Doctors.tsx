import { AlertTriangle, CalendarDays, Clock, Mail, Pencil, Phone, Plus, Stethoscope } from 'lucide-react'
import { useEffect, useState, type SubmitEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, ApiError } from '../api'
import Avatar from '../components/Avatar'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/Toast'
import { describeWeek } from '../hours'
import type { Doctor, HoursBlock } from '../types'

type Open = number | 'new' | null

export default function Doctors() {
  const [doctors, setDoctors] = useState<Doctor[] | null>(null)
  // Null for a doctor whose hours could not be loaded. The list still shows.
  const [hours, setHours] = useState<Record<number, HoursBlock[] | null>>({})
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [open, setOpen] = useState<Open>(null)
  const toast = useToast()
  const navigate = useNavigate()

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      const found = await api<Doctor[]>('/doctors', { signal })
      const weeks = await Promise.all(
        found.map((d) =>
          api<HoursBlock[]>(`/doctors/${d.id}/working-hours`, { signal }).catch((e) => {
            if (!(e instanceof ApiError)) throw e // a cancelled load
            return null
          }),
        ),
      )
      setDoctors(found)
      setHours(Object.fromEntries(found.map((d, n) => [d.id, weeks[n]])))
      setError('')
    }
    load().catch((e) => e instanceof ApiError && setError(e.message))
    return () => controller.abort()
  }, [reload])

  const close = () => setOpen(null)
  const refresh = () => setReload((n) => n + 1)

  return (
    <div className="space-y-5">
      <PageHeader
        title="Doctors"
        description="Who can be booked, and when they work."
        action={
          <button type="button" className="button" onClick={() => setOpen('new')}>
            <Plus aria-hidden className="size-5" />
            New doctor
          </button>
        }
      />

      {open === 'new' && (
        <section aria-label="New doctor" className="card max-w-xl p-5">
          <h2 className="mb-3 text-lg font-semibold">New doctor</h2>
          <DoctorForm
            onCancel={close}
            onSaved={(doctor) => {
              toast(`Added ${doctor.name}. Welcome message recorded. Now add their working hours.`)
              navigate(`/doctors/${doctor.id}#hours-title`) // without hours nobody can book them
            }}
          />
        </section>
      )}
      {error && (
        <p role="alert" className="error">
          {error}{' '}
          <button type="button" className="link" onClick={refresh}>
            Try again
          </button>
        </p>
      )}
      {!doctors && !error && <p className="text-muted">Loading doctors...</p>}
      {doctors?.length === 0 && <p className="text-muted">No doctors yet.</p>}

      <ul className="grid gap-4 lg:grid-cols-2">
        {doctors?.map((doctor) => {
          const editing = open === doctor.id
          const blocks = hours[doctor.id]
          const week = blocks ? describeWeek(blocks) : null
          return (
            <li key={doctor.id} aria-label={doctor.name} className="card p-5">
              {editing ? (
                <DoctorForm
                  doctor={doctor}
                  onCancel={close}
                  onSaved={(saved) => {
                    toast(`Saved ${saved.name}.`)
                    refresh()
                    close()
                  }}
                />
              ) : (
                <>
                  <div className="flex items-start gap-3">
                    <Avatar name={doctor.name} />
                    <div className="min-w-0 flex-1 wrap-anywhere">
                      <p className="text-lg font-semibold">{doctor.name}</p>
                      <p className="mt-1 flex flex-wrap gap-2">
                        <span className="tag bg-brand-soft text-brand-dark">
                          <Stethoscope aria-hidden className="size-3" />
                          {doctor.specialty}
                        </span>
                        <span className={`tag ${doctor.active ? 'bg-ok-soft text-[#00401e]' : 'bg-canvas text-muted'}`}>
                          {doctor.active ? 'Active' : 'Inactive'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
                    {doctor.email && (
                      <span className="flex items-center gap-1.5">
                        <Mail aria-hidden className="size-4" />
                        {doctor.email}
                      </span>
                    )}
                    {doctor.phone && (
                      <span className="flex items-center gap-1.5">
                        <Phone aria-hidden className="size-4" />
                        {doctor.phone}
                      </span>
                    )}
                    {!doctor.email && !doctor.phone && (
                      <span className="flex items-center gap-1.5 font-semibold text-danger">
                        <AlertTriangle aria-hidden className="size-4" />
                        No contact details, so messages cannot reach this doctor
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex gap-2 text-sm text-muted">
                    <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />
                    <div>
                      {week === null && <p>Hours could not be loaded.</p>}
                      {week?.length === 0 && <p>No working hours yet.</p>}
                      {week?.map((line) => <p key={line}>{line}</p>)}
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                    <button
                      type="button"
                      className="button-plain"
                      onClick={() => setOpen(doctor.id)}
                    >
                      <Pencil aria-hidden className="size-4" />
                      Edit
                    </button>
                    <Link to={`/doctors/${doctor.id}`} className="button-plain">
                      <CalendarDays aria-hidden className="size-4" />
                      View schedule
                    </Link>
                  </div>
                </>
              )}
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
  const [email, setEmail] = useState(doctor?.email ?? '')
  const [phone, setPhone] = useState(doctor?.phone ?? '')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function save(event: SubmitEvent) {
    event.preventDefault()
    setSending(true)
    setError('')
    // Blank means no contact detail, so messages fall back or are not sent.
    const contact = { email: email.trim() || null, phone: phone.trim() || null }
    try {
      onSaved(
        doctor
          ? await api<Doctor>(`/doctors/${doctor.id}`, {
              method: 'PATCH',
              body: { name, specialty, active, ...contact },
            })
          : await api<Doctor>('/doctors', { method: 'POST', body: { name, specialty, ...contact } }),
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
      <label className="label">
        Email (optional)
        <input
          type="email"
          className="field"
          maxLength={200}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className="label">
        Phone (optional)
        <input
          type="tel"
          className="field"
          maxLength={200}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </label>
      <p className="text-sm text-muted">
        Messages about appointments go to the email, or to the phone by SMS if there is no email.
      </p>
      {doctor && (
        <label className="flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            className="size-5 accent-brand"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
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
        <button type="button" className="button-plain" disabled={sending} onClick={onCancel}>
          Close
        </button>
      </div>
    </form>
  )
}
