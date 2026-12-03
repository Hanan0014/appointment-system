import { useState } from 'react'
import PatientForm from '../components/PatientForm'
import usePatientSearch from '../components/usePatientSearch'

const MOST_RESULTS = 20 // the API returns no more than this

export default function Patients() {
  const [query, setQuery] = useState('')
  const [reload, setReload] = useState(0)
  const [open, setOpen] = useState<number | 'new' | null>(null)
  const { results, error } = usePatientSearch(query, reload)

  function close() {
    setOpen(null)
  }

  function saved() {
    close()
    setReload((n) => n + 1)
  }

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-slate-900">Patients</h1>
        <button type="button" className="button" onClick={() => setOpen('new')}>
          New patient
        </button>
      </div>

      {open === 'new' && (
        <section aria-label="New patient" className="mt-4">
          <PatientForm cancelLabel="Close" onSaved={saved} onCancel={close} />
        </section>
      )}

      <label className="label mt-4">
        Search by name or phone
        <input
          type="search"
          className="field mt-1"
          maxLength={200}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="error mt-4">
          {error}{' '}
          <button type="button" className="link" onClick={() => setReload((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
      {!results && !error && <p className="mt-4 text-slate-600">Loading patients...</p>}
      {results?.length === 0 && <p className="mt-4 text-slate-600">No matching patients.</p>}

      <ul className="mt-4 space-y-2">
        {results?.map((patient) => (
          <li key={patient.id} className="rounded-lg border border-slate-200 bg-white p-3">
            {open === patient.id ? (
              <PatientForm
                patient={patient}
                cancelLabel="Close"
                onSaved={saved}
                onCancel={close}
              />
            ) : (
              <div className="flex items-start justify-between gap-4 text-sm">
                <div className="min-w-0 wrap-anywhere">
                  <p className="font-medium text-slate-900">{patient.full_name}</p>
                  <p className="text-slate-600">
                    {patient.phone}, born {patient.date_of_birth}
                    {patient.email && `, ${patient.email}`}
                  </p>
                </div>
                <button
                  type="button"
                  className="link"
                  aria-label={`Edit ${patient.full_name}`}
                  onClick={() => setOpen(patient.id)}
                >
                  Edit
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {results?.length === MOST_RESULTS && (
        <p className="mt-3 text-sm text-slate-600">
          Showing the first {MOST_RESULTS}. Search to narrow the list.
        </p>
      )}
    </div>
  )
}
