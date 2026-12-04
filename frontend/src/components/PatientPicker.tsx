import { useState } from 'react'
import { Link } from 'react-router'
import type { Patient } from '../types'
import usePatientSearch from './usePatientSearch'

type Props = {
  patient: Patient | null
  initialQuery: string
  onPick: (patient: Patient | null) => void
}

/** Search for an existing patient. New patients are added on the Patients page. */
export default function PatientPicker({ patient, initialQuery, onPick }: Props) {
  const [query, setQuery] = useState(initialQuery)
  const { results, error } = usePatientSearch(query)

  if (patient) {
    return (
      <p className="flex flex-wrap items-center gap-x-3 text-sm">
        <span className="font-semibold">{patient.full_name}</span>
        <span className="text-muted">
          {patient.phone}, born {patient.date_of_birth}
        </span>
        <button type="button" className="link" onClick={() => onPick(null)}>
          Change
        </button>
      </p>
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
          className="mt-2 max-h-40 divide-y divide-line overflow-y-auto rounded-md border border-line"
        >
          {results.map((found) => (
            <li key={found.id}>
              <button
                type="button"
                onClick={() => onPick(found)}
                className="w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-brand-soft"
              >
                <span className="font-medium">{found.full_name}</span>{' '}
                <span className="text-muted">
                  {found.phone}, born {found.date_of_birth}
                </span>
              </button>
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted">No matching patients.</li>
          )}
        </ul>
      )}
      <p className="mt-2 text-sm text-muted">
        Not listed? Add new patients on the{' '}
        <Link to="/patients" className="link">
          Patients page
        </Link>
        .
      </p>
    </div>
  )
}
