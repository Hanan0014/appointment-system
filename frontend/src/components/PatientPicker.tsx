import { useEffect, useState } from 'react'
import { api, ApiError } from '../api'
import { todayInClinic } from '../time'
import type { Patient } from '../types'

const WAIT_FOR_TYPING_MS = 250

type Props = {
  patient: Patient | null
  initialQuery: string
  onPick: (patient: Patient | null) => void
}

/** Search for a patient, or add a new one without leaving the booking. */
export default function PatientPicker({ patient, initialQuery, onPick }: Props) {
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState<Patient[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api<Patient[]>(`/patients?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then((found) => {
          setResults(found)
          setError('')
        })
        .catch((e) => e instanceof ApiError && setError(e.message))
    }, WAIT_FOR_TYPING_MS)
    // Typing again cancels the old search, so a slow reply cannot replace a newer one.
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  if (patient) {
    return (
      <p className="flex flex-wrap items-center gap-x-3 text-sm">
        <span className="font-medium text-slate-900">{patient.full_name}</span>
        <span className="text-slate-600">
          {patient.phone}, born {patient.date_of_birth}
        </span>
        <button type="button" className="link" onClick={() => onPick(null)}>
          Change
        </button>
      </p>
    )
  }

  if (adding) {
    return <NewPatient onAdded={onPick} onCancel={() => setAdding(false)} />
  }

  return (
    <div>
      <input
        aria-label="Search patients"
        placeholder="Search by name or phone"
        value={query}
        maxLength={200}
        onChange={(e) => setQuery(e.target.value)}
        className="field"
      />
      {error && (
        <p role="alert" className="error mt-2">
          {error}
        </p>
      )}
      {results && (
        <ul
          aria-label="Matching patients"
          className="mt-2 max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200"
        >
          {results.map((found) => (
            <li key={found.id}>
              <button
                type="button"
                onClick={() => onPick(found)}
                className="w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-slate-100"
              >
                <span className="font-medium">{found.full_name}</span>{' '}
                <span className="text-slate-600">
                  {found.phone}, born {found.date_of_birth}
                </span>
              </button>
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-3 py-2 text-sm text-slate-600">No matching patients.</li>
          )}
        </ul>
      )}
      <button type="button" className="link mt-2 text-sm" onClick={() => setAdding(true)}>
        Add a new patient
      </button>
    </div>
  )
}

type NewPatientProps = { onAdded: (patient: Patient) => void; onCancel: () => void }

function NewPatient({ onAdded, onCancel }: NewPatientProps) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [born, setBorn] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function add() {
    setSending(true)
    setError('')
    try {
      const body = { full_name: name, phone, date_of_birth: born }
      onAdded(await api<Patient>('/patients', { method: 'POST', body }))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
      setSending(false)
    }
  }

  // Not a form, because it sits inside the booking form.
  return (
    <div className="space-y-2 rounded-md border border-slate-200 p-3">
      <label className="label">
        Full name
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="label">
        Phone
        <input
          type="tel"
          className="field"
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
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="flex items-center gap-4 text-sm">
        <button
          type="button"
          className="button"
          disabled={sending || !name.trim() || !phone.trim() || !born}
          onClick={add}
        >
          {sending ? 'Adding...' : 'Add patient'}
        </button>
        <button type="button" className="link" disabled={sending} onClick={onCancel}>
          Back to search
        </button>
      </div>
    </div>
  )
}
