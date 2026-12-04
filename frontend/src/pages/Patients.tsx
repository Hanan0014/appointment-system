import { Pencil, Search, UserPlus } from 'lucide-react'
import { Fragment, useState } from 'react'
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
    toast(`${added ? `Added ${name}. Welcome message recorded.` : `Saved ${name}.`}`)
    close()
    setReload((n) => n + 1)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Patients"
        description="Find a patient by name or phone number, or add a new one."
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

      {results && results.length > 0 && (
        <div className="card relative overflow-x-auto">
          {/* relative above keeps the hidden screen-reader text inside this box on phones */}
          <table className="w-full min-w-[44rem] text-left text-sm">
            <caption className="sr-only">Patients, sorted by name</caption>
            <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Name</th>
                <th scope="col" className="px-4 py-3 font-semibold">Date of birth</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Age</th>
                <th scope="col" className="px-4 py-3 font-semibold">Phone</th>
                <th scope="col" className="px-4 py-3 font-semibold">Email</th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {results.map((patient) => (
                <Fragment key={patient.id}>
                  <tr className="hover:bg-canvas/60">
                    <th scope="row" className="px-4 py-3 font-semibold">
                      <span className="flex items-center gap-3">
                        <Avatar name={patient.full_name} size="sm" />
                        <span className="wrap-anywhere">{patient.full_name}</span>
                      </span>
                    </th>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {formatDay(patient.date_of_birth).replace(/^\w+, /, '')}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {ageOn(patient.date_of_birth, today)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{patient.phone}</td>
                    <td className="px-4 py-3 text-muted wrap-anywhere">{patient.email ?? 'None'}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        className="button-plain px-3 py-1.5"
                        aria-label={`Edit ${patient.full_name}`}
                        onClick={() => setOpen(patient.id)}
                      >
                        <Pencil aria-hidden className="size-4" />
                        Edit
                      </button>
                    </td>
                  </tr>
                  {open === patient.id && (
                    <tr className="bg-canvas">
                      <td colSpan={6} className="px-4 py-4">
                        <h2 className="mb-3 font-semibold">Edit {patient.full_name}</h2>
                        <PatientForm
                          patient={patient}
                          cancelLabel="Close"
                          onSaved={(p) => saved(p.full_name, false)}
                          onCancel={close}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {results?.length === MOST_RESULTS && (
        <p className="text-sm text-muted">Showing the first {MOST_RESULTS}. Search to narrow the list.</p>
      )}
    </div>
  )
}
