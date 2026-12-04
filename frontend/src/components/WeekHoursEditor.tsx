import { AlertTriangle, CheckCircle2, Coffee, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { api, ApiError } from '../api'
import { addTime, breaksIn, fromWeek, problemIn, toWeek, withBreak, type TimeRange } from '../hours'
import type { HoursBlock } from '../types'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const QUARTER_HOUR_SECONDS = 900

// Each time keeps its key when others are removed, so inputs never swap values.
type Row = TimeRange & { key: number }
let nextKey = 0
const withKeys = (ranges: TimeRange[]): Row[] => ranges.map((r) => ({ ...r, key: nextKey++ }))

type Props = { doctorId: number; onSaved: (blocks: HoursBlock[]) => void }

/** A row per weekday, each with one or more times. Gaps between times are breaks. */
export default function WeekHoursEditor({ doctorId, onSaved }: Props) {
  const url = `/doctors/${doctorId}/working-hours`
  // Null until loaded. Saving before then would delete the doctor's real hours.
  const [week, setWeek] = useState<Row[][] | null>(null)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [summary, setSummary] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const summaryRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    api<HoursBlock[]>(url, { signal: controller.signal })
      .then((blocks) => {
        setWeek(toWeek(blocks).map(withKeys))
        setSaved(JSON.stringify(blocks))
      })
      .catch((e) => e instanceof ApiError && setError(e.message))
    return () => controller.abort()
  }, [url])

  useEffect(() => {
    if (summary.length) summaryRef.current?.focus() // as the NHS error summary pattern says
  }, [summary])

  const plain = (rows: Row[]) => rows.map(({ start, end }) => ({ start, end }))
  const changed = week !== null && JSON.stringify(fromWeek(week.map(plain))) !== saved

  function setDay(day: number, ranges: TimeRange[]) {
    setWeek((current) => current && current.map((rows, n) => (n === day ? withKeys(ranges) : rows)))
    setMessage('')
    setSummary([])
  }

  function change(day: number, key: number, values: Partial<TimeRange>) {
    setWeek((current) =>
      current &&
      current.map((rows, n) =>
        n === day ? rows.map((row) => (row.key === key ? { ...row, ...values } : row)) : rows,
      ),
    )
    setMessage('')
  }

  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (!week) return
    const problems = week.flatMap((rows, day) => {
      const problem = problemIn(rows)
      return problem ? [`${DAYS[day]}: ${problem}`] : []
    })
    setSummary(problems)
    setMessage('')
    if (problems.length) return
    setSending(true)
    setError('')
    try {
      const blocks = await api<HoursBlock[]>(url, { method: 'PUT', body: fromWeek(week.map(plain)) })
      setWeek(toWeek(blocks).map(withKeys))
      setSaved(JSON.stringify(blocks))
      setMessage('Hours saved.')
      onSaved(blocks)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
    }
    setSending(false)
  }

  return (
    <form onSubmit={save} noValidate aria-labelledby="hours-title" className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 id="hours-title" className="text-lg font-semibold">
            Weekly working hours
          </h2>
          <p className="text-sm text-muted">
            Melbourne time, in 15-minute steps. Add a break to split a day. Changes do not move
            existing appointments.
          </p>
        </div>
      </div>

      {summary.length > 0 && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          role="alert"
          className="m-5 rounded-lg border-2 border-danger p-4"
        >
          <h3 className="font-semibold">There is a problem</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {summary.map((problem) => (
              <li key={problem}>
                <a className="link text-danger" href={`#hours-${problem.split(':')[0].toLowerCase()}`}>
                  {problem}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!week && !error && <p className="p-5 text-muted">Loading hours...</p>}

      <ul className="divide-y divide-line">
        {week?.map((rows, day) => {
          const name = DAYS[day]
          const problem = summary.length ? problemIn(rows) : null
          const breaks = breaksIn(rows)
          const split = withBreak(plain(rows))
          const more = addTime(plain(rows))
          return (
            <li
              key={name}
              id={`hours-${name.toLowerCase()}`}
              className={`grid gap-3 px-5 py-4 sm:grid-cols-[10rem_1fr] ${problem ? 'border-l-4 border-l-danger' : ''}`}
            >
              <label className="flex items-center gap-2 self-start pt-2 font-semibold">
                <input
                  type="checkbox"
                  className="size-5 accent-brand"
                  checked={rows.length > 0}
                  onChange={(e) => setDay(day, e.target.checked ? addTime([]) ?? [] : [])}
                />
                {name}
              </label>
              <div className="space-y-2">
                {rows.length === 0 && <p className="pt-2 text-sm text-muted">Not working</p>}
                {rows.map((row, n) => (
                  <div key={row.key} className="flex flex-wrap items-center gap-2">
                    <input
                      type="time"
                      aria-label={`${name} start ${n + 1}`}
                      min="00:00" // steps count from here, not from the current value
                      step={QUARTER_HOUR_SECONDS}
                      className="field w-auto"
                      value={row.start}
                      onChange={(e) => change(day, row.key, { start: e.target.value })}
                    />
                    <span className="text-sm text-muted">to</span>
                    <input
                      type="time"
                      aria-label={`${name} end ${n + 1}`}
                      min="00:00"
                      step={QUARTER_HOUR_SECONDS}
                      className="field w-auto"
                      value={row.end}
                      onChange={(e) => change(day, row.key, { end: e.target.value })}
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${name} time ${n + 1}`}
                      className="cursor-pointer rounded-lg p-2 text-muted hover:bg-danger-soft hover:text-danger"
                      onClick={() => setDay(day, plain(rows.filter((r) => r.key !== row.key)))}
                    >
                      <X aria-hidden className="size-4" />
                    </button>
                  </div>
                ))}
                {breaks.map((text) => (
                  <p key={text} className="flex items-center gap-2 text-sm text-muted">
                    <Coffee aria-hidden className="size-4" />
                    Break {text}
                  </p>
                ))}
                {problem && (
                  <p className="flex items-center gap-2 text-sm font-semibold text-danger">
                    <AlertTriangle aria-hidden className="size-4" />
                    {problem}
                  </p>
                )}
                {rows.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      aria-label={`Add a break on ${name}`}
                      className="button-plain px-2.5 py-1.5 text-sm"
                      disabled={!split}
                      onClick={() => split && setDay(day, split)}
                    >
                      <Coffee aria-hidden className="size-4" />
                      Add a break
                    </button>
                    <button
                      type="button"
                      aria-label={`Add time on ${name}`}
                      className="button-plain px-2.5 py-1.5 text-sm"
                      disabled={!more}
                      onClick={() => more && setDay(day, more)}
                    >
                      <Plus aria-hidden className="size-4" />
                      Add time
                    </button>
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
        <button type="submit" className="button" disabled={!week || sending || !changed}>
          {sending ? 'Saving...' : 'Save hours'}
        </button>
        {changed && !sending && <span className="text-sm font-semibold text-muted">Unsaved changes</span>}
        {message && (
          <p role="status" className="flex items-center gap-2 font-semibold text-ok">
            <CheckCircle2 aria-hidden className="size-4" />
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="error w-full">
            {error}
          </p>
        )}
      </div>
    </form>
  )
}
