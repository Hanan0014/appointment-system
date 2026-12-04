import { useState } from 'react'
import { api, ApiError } from '../api'
import { todayInClinic } from '../time'
import type { Patient } from '../types'

type Props = {
  /** Given when editing. */
  patient?: Patient
  cancelLabel: string
  onSaved: (patient: Patient) => void
  onCancel: () => void
}

/** Not a form element, because it also sits inside the booking form. */
export default function PatientForm({ patient, cancelLabel, onSaved, onCancel }: Props) {
  const [name, setName] = useState(patient?.full_name ?? '')
  const [phone, setPhone] = useState(patient?.phone ?? '')
  const [born, setBorn] = useState(patient?.date_of_birth ?? '')
  const [email, setEmail] = useState(patient?.email ?? '')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setSending(true)
    setError('')
    const body = {
      full_name: name,
      phone,
      date_of_birth: born,
      email: email.trim() || null,
    }
    try {
      onSaved(
        patient
          ? await api<Patient>(`/patients/${patient.id}`, { method: 'PATCH', body })
          : await api<Patient>('/patients', { method: 'POST', body }),
      )
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
      setSending(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="label">
          Full name
          <input
            className="field"
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="label">
          Phone
          <input
            type="tel"
            className="field"
            maxLength={200}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
        <label className="label">
          Date of birth
          <input
            type="date"
            max={todayInClinic()}
            className="field"
            value={born}
            onChange={(e) => setBorn(e.target.value)}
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
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          className="button"
          disabled={sending || !name.trim() || !phone.trim() || !born}
          onClick={save}
        >
          {sending ? 'Saving...' : patient ? 'Save changes' : 'Add patient'}
        </button>
        <button type="button" className="button-plain" disabled={sending} onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    </div>
  )
}
