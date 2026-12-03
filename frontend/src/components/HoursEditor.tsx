import { useEffect, useState, type SubmitEvent } from 'react'
import { api, ApiError } from '../api'
import type { HoursBlock } from '../types'

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const QUARTER_HOUR_SECONDS = 900

// The key stays with a row, so removing one does not mix up the others.
type Row = HoursBlock & { key: number }
let nextKey = 0
const toRow = (block: HoursBlock): Row => ({ ...block, key: nextKey++ })

export default function HoursEditor({ doctorId, onClose }: { doctorId: number; onClose: () => void }) {
  const url = `/doctors/${doctorId}/working-hours`
  // Null until loaded. Saving before then would delete the doctor's real hours.
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    api<HoursBlock[]>(url, { signal: controller.signal })
      .then((blocks) => setRows(blocks.map(toRow)))
      .catch((e) => e instanceof ApiError && setError(e.message))
    return () => controller.abort()
  }, [url])

  function edit(update: (rows: Row[]) => Row[]) {
    setRows((current) => current && update(current))
    setMessage('')
  }

  function change(key: number, values: Partial<HoursBlock>) {
    edit((current) => current.map((row) => (row.key === key ? { ...row, ...values } : row)))
  }

  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (!rows) return
    setSending(true)
    setError('')
    setMessage('')
    const body = rows.map(({ weekday, start_time, end_time }) => ({ weekday, start_time, end_time }))
    try {
      const blocks = await api<HoursBlock[]>(url, { method: 'PUT', body })
      setRows(blocks.map(toRow))
      setMessage('Hours saved.')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
    }
    setSending(false)
  }

  return (
    <form onSubmit={save} className="mt-3 space-y-3 border-t border-slate-200 pt-3 text-sm">
      <p className="text-slate-600">
        Clinic time, in steps of 15 minutes. Changing hours does not move existing appointments.
      </p>
      {!rows && !error && <p className="text-slate-600">Loading hours...</p>}
      {rows?.length === 0 && <p className="text-slate-600">No working hours.</p>}
      <ul className="space-y-2">
        {rows?.map((row) => (
          <li key={row.key} className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Day"
              className="field w-auto"
              value={row.weekday}
              onChange={(e) => change(row.key, { weekday: Number(e.target.value) })}
            >
              {WEEKDAYS.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </select>
            <input
              type="time"
              aria-label="Start"
              required
              min="00:00" // steps count from here, not from the current value
              step={QUARTER_HOUR_SECONDS}
              className="field w-auto"
              value={row.start_time}
              onChange={(e) => change(row.key, { start_time: e.target.value })}
            />
            <span>to</span>
            <input
              type="time"
              aria-label="End"
              required
              min="00:00" // steps count from here, not from the current value
              step={QUARTER_HOUR_SECONDS}
              className="field w-auto"
              value={row.end_time}
              onChange={(e) => change(row.key, { end_time: e.target.value })}
            />
            <button
              type="button"
              className="link"
              onClick={() => edit((current) => current.filter((r) => r.key !== row.key))}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="button" disabled={!rows || sending}>
          {sending ? 'Saving...' : 'Save hours'}
        </button>
        <button
          type="button"
          className="link"
          disabled={!rows}
          onClick={() =>
            edit((current) => [
              ...current,
              toRow({ weekday: 0, start_time: '09:00', end_time: '17:00' }),
            ])
          }
        >
          Add a block
        </button>
        <button type="button" className="link" onClick={onClose}>
          Close
        </button>
      </div>
    </form>
  )
}
