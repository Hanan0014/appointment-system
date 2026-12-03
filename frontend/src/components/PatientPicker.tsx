import { useState } from 'react'
import type { Patient } from '../types'
import PatientForm from './PatientForm'
import usePatientSearch from './usePatientSearch'

type Props = {
  patient: Patient | null
  initialQuery: string
  onPick: (patient: Patient | null) => void
}

/** Search for a patient, or add a new one without leaving the booking. */
export default function PatientPicker({ patient, initialQuery, onPick }: Props) {
  const [query, setQuery] = useState(initialQuery)
  const [adding, setAdding] = useState(false)
  const { results, error } = usePatientSearch(query)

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
    return (
      <PatientForm
        cancelLabel="Back to search"
        onSaved={onPick}
        onCancel={() => setAdding(false)}
      />
    )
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
