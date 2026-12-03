// The browser may be anywhere, so every time is shown in the clinic's timezone.
export const CLINIC_TZ = 'Australia/Melbourne'

const timeFormat = new Intl.DateTimeFormat('en-AU', {
  timeZone: CLINIC_TZ,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})

const dateFormat = new Intl.DateTimeFormat('en-AU', {
  timeZone: CLINIC_TZ,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

const ymdFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: CLINIC_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** "2026-12-06T22:00:00Z" becomes "9:00 am". */
export function formatClinicTime(iso: string): string {
  // Some browsers put a special narrow space before "am".
  return timeFormat.format(new Date(iso)).replace(/\s/g, ' ').toLowerCase()
}

/** "2026-12-06T22:00:00Z" becomes "Monday, 7 December 2026". */
export function formatClinicDate(iso: string): string {
  return dateFormat.format(new Date(iso)).replace(/^(\w+),? /, '$1, ')
}

/** The clinic's current date as YYYY-MM-DD. */
export function todayInClinic(now: Date = new Date()): string {
  return ymdFormat.format(now)
}

/** Move a YYYY-MM-DD date by whole days. UTC has no clock changes, so days stay whole. */
export function addDays(ymd: string, days: number): string {
  const date = new Date(`${ymd}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
