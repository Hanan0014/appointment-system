import { Cake, Mail, Pencil, Phone, Search, UserPlus } from 'lucide-react'
import { useState } from 'react'
import Avatar from '../components/Avatar'
import PageHeader from '../components/PageHeader'
import PatientForm from '../components/PatientForm'
import { useToast } from '../components/Toast'
import usePatientSearch from '../components/usePatientSearch'
import { ageOn, formatDay, todayInClinic } from '../time'

const MOST_RESULTS = 20 // the API returns no more than this

export default function Patients() {
  const [query, setQuery] = useState('')
  const [reload, setReload] = useState(0)
  const [open, setOpen] = useState<number | 'new' | null>(null)
  const { results, error } = usePatientSearch(query, reload)
  const toast = useToast()
  const today = todayInClinic()

  function close() {
    setOpen(null)
  }

  function saved(name: string, added: boolean) {
    toast(`${added ? 'Added' : 'Saved'} ${name}.`)
    close()
    setReload((n) => n + 1)
  }

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader
        title="Patients"
        description="Find a patient by name or phone number."
        action={
          <button type="button" className="button" onClick={() => setOpen('new')}>
            <UserPlus aria-hidden className="size-5" />
            New patient
          </button>
        }
      />

      {open === 'new' && (
        <section aria-label="New patient" className="card p-5">
          <h2 className="mb-3 text-lg font-semibold">New patient</h2>
          <PatientForm cancelLabel="Close" onSaved={(p) => saved(p.full_name, true)} onCancel={close} />
        </section>
      )}

      <label className="card flex items-center gap-3 px-4 py-3">
        <Search aria-hidden className="size-5 text-muted" />
        <span className="sr-only">Search by name or phone</span>
        <input
          type="search"
          placeholder="Search by name or phone"
          className="w-full bg-transparent py-1 text-base outline-offset-4"
          maxLength={200}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      {error && (
        <p role="alert" className="error">
          {error}{' '}
          <button type="button" className="link" onClick={() => setReload((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
      {!results && !error && <p className="text-muted">Loading patients...</p>}
      {results?.length === 0 && <p className="card p-6 text-center text-muted">No matching patients.</p>}

      <ul className="card divide-y divide-line empty:hidden">
        {results?.map((patient) => (
          <li key={patient.id} className="p-4">
            {open === patient.id ? (
              <PatientForm
                patient={patient}
                cancelLabel="Close"
                onSaved={(p) => saved(p.full_name, false)}
                onCancel={close}
              />
            ) : (
              <div className="flex items-center gap-4">
                <Avatar name={patient.full_name} />
                <div className="min-w-0 flex-1 text-sm wrap-anywhere">
                  <p className="text-base font-semibold">{patient.full_name}</p>
                  <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-muted">
                    <span className="flex items-center gap-1.5">
                      <Phone aria-hidden className="size-3.5" />
                      {patient.phone}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Cake aria-hidden className="size-3.5" />
                      Born {formatDay(patient.date_of_birth).replace(/^\w+, /, '')} (age{' '}
                      {ageOn(patient.date_of_birth, today)})
                    </span>
                    {patient.email && (
                      <span className="flex items-center gap-1.5">
                        <Mail aria-hidden className="size-3.5" />
                        {patient.email}
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="button-plain"
                  aria-label={`Edit ${patient.full_name}`}
                  onClick={() => setOpen(patient.id)}
                >
                  <Pencil aria-hidden className="size-4" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {results?.length === MOST_RESULTS && (
        <p className="text-sm text-muted">Showing the first {MOST_RESULTS}. Search to narrow the list.</p>
      )}
    </div>
  )
}
