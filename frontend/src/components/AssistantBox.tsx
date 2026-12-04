import { Search, Sparkles } from 'lucide-react'
import { useEffect, useState, type SubmitEvent } from 'react'
import { api, ApiError } from '../api'
import { formatClinicDate, formatClinicTime, formatDay, todayInClinic } from '../time'
import type { AssistantResult, Doctor, Intent } from '../types'
import type { BookingStart } from './BookDialog'
import VoiceButton from './VoiceButton'

type Props = { doctors: Doctor[]; onBook: (start: BookingStart) => void }

/** Turns a typed request into real free times. Booking still uses the normal form. */
export default function AssistantBox({ doctors, onBook }: Props) {
  const [enabled, setEnabled] = useState(false)
  const [voice, setVoice] = useState(false)
  const [text, setText] = useState('')
  const [result, setResult] = useState<AssistantResult | null>(null)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    api<{ enabled: boolean; voice: boolean }>('/assistant/status', { signal: controller.signal })
      .then((reply) => {
        setEnabled(reply.enabled)
        setVoice(reply.voice)
      })
      .catch(() => {}) // the box stays hidden, and manual booking still works
    return () => controller.abort()
  }, [])

  if (!enabled) return null

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!text.trim() || sending) return
    setSending(true)
    setError('')
    setResult(null)
    try {
      setResult(await api<AssistantResult>('/assistant/parse', { method: 'POST', body: { text } }))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
    }
    setSending(false)
  }

  function typed(value: string) {
    setText(value)
    setResult(null) // an old answer must not sit under a new request
    setError('')
  }

  return (
    <section aria-label="Booking assistant" className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line bg-brand-soft/60 px-4 py-3">
        <span className="grid size-8 place-items-center rounded-lg bg-brand text-white">
          <Sparkles aria-hidden className="size-4" />
        </span>
        <div>
          <h2 className="font-semibold">Booking assistant</h2>
          <p className="text-xs text-muted">
            {voice ? 'Type or say what the caller wants' : 'Type what the caller wants'}, then check
            the details before booking.
          </p>
        </div>
      </div>
      <div className="p-4">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="label min-w-0 flex-1 basis-64">
          Describe the booking
          <input
            className="field mt-1"
            placeholder="Dr Perera next Tuesday afternoon, 30 min for Nimal"
            maxLength={500}
            value={text}
            disabled={sending}
            onChange={(e) => typed(e.target.value)}
          />
        </label>
        {voice && (
          <VoiceButton
            disabled={sending}
            onText={typed}
            onError={(message) => {
              setResult(null)
              setError(message)
            }}
          />
        )}
        <button type="submit" className="button" disabled={sending || !text.trim()}>
          <Search aria-hidden className="size-4" />
          {sending ? 'Looking...' : 'Find times'}
        </button>
      </form>
      <p className="mt-2 text-xs text-muted">
        Requests go to an outside AI service. Use invented patient names only.
      </p>

      {error && (
        <p role="alert" className="error mt-3">
          {error}
        </p>
      )}
      <div aria-live="polite">
        {result && (
          <div className="mt-4 space-y-3 border-t border-line pt-4">
            <Understood intent={result.intent} doctors={doctors} />
            <p className="text-sm">{result.message}</p>
            {result.slots.length > 0 && (
              <ul aria-label="Suggested times" className="flex flex-wrap gap-2">
                {result.slots.map((slot) => (
                  <li key={`${slot.doctor_id} ${slot.start_at}`}>
                    <button
                      type="button"
                      className="button-plain text-left text-sm"
                      onClick={() =>
                        onBook({
                          ...startFrom(result.intent),
                          doctorId: slot.doctor_id,
                          date: todayInClinic(new Date(slot.start_at)),
                          startAt: slot.start_at,
                        })
                      }
                    >
                      <span className="block font-semibold">
                        {formatClinicTime(slot.start_at)}, {slot.doctor_name}
                      </span>
                      <span className="block font-normal">{formatClinicDate(slot.start_at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {result.slots.length === 0 && (
              <button
                type="button"
                className="link text-sm"
                onClick={() => onBook(startFrom(result.intent))}
              >
                Continue in the booking form
              </button>
            )}
          </div>
        )}
      </div>
      </div>
    </section>
  )
}

/** Show what the AI understood, so the receptionist can spot a mistake. */
function Understood({ intent, doctors }: { intent: Intent; doctors: Doctor[] }) {
  const doctor = doctors.find((d) => d.id === intent.doctor_id)?.name ?? intent.specialty
  const { date_from: from, date_to: to } = intent
  const date = from && to && (from === to ? formatDay(from) : `${formatDay(from)} to ${formatDay(to)}`)
  const part = intent.part_of_day === 'any' ? null : intent.part_of_day
  const facts = [
    ['Doctor', doctor],
    ['Date', date],
    ['Time of day', part],
    ['Duration', intent.duration_min && `${intent.duration_min} minutes`],
    ['Patient', intent.patient_query],
    ['Description', intent.reason],
  ].filter(([, value]) => value)
  if (facts.length === 0) return null

  return (
    <div>
      <p className="text-sm font-semibold">Understood as (please check):</p>
      <dl className="mt-1 flex flex-wrap gap-2 text-sm">
        {facts.map(([name, value]) => (
          <div key={name} className="max-w-full rounded-md bg-brand-soft px-2 py-1 wrap-anywhere">
            <dt className="inline text-muted">{name}: </dt>
            <dd className="inline font-semibold text-brand-dark">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** Carry the known values into the booking form. Unknown ones use its defaults. */
function startFrom(intent: Intent): BookingStart {
  return {
    doctorId: intent.doctor_id ?? undefined,
    date: intent.date_from ?? undefined,
    duration: intent.duration_min ?? undefined,
    patientQuery: intent.patient_query ?? undefined,
    reason: intent.reason ?? undefined,
  }
}
