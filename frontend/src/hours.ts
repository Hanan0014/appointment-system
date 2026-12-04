import { formatMinutes, toMinutes } from './time'
import type { HoursBlock } from './types'

const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** "9:00 am to 12:00 pm, 1:00 pm to 5:00 pm" for one day's blocks. */
export function describeDay(blocks: HoursBlock[]): string {
  return [...blocks]
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
    .map((b) => `${formatMinutes(toMinutes(b.start_time))} to ${formatMinutes(toMinutes(b.end_time))}`)
    .join(', ')
}

/** Group days with the same hours: "Mon to Fri: 9:00 am to 5:00 pm". */
export function describeWeek(blocks: HoursBlock[]): string[] {
  const byDay = SHORT_DAYS.map((_, day) => describeDay(blocks.filter((b) => b.weekday === day)))
  const lines: string[] = []
  let first = 0
  for (let day = 1; day <= 7; day++) {
    if (day < 7 && byDay[day] === byDay[first]) continue
    if (byDay[first]) {
      const last = day - 1
      const days =
        first === last
          ? SHORT_DAYS[first]
          : `${SHORT_DAYS[first]} to ${SHORT_DAYS[last]}`
      lines.push(`${days}: ${byDay[first]}`)
    }
    first = day
  }
  return lines
}

/** One time range in a day, as "HH:MM" clinic times. */
export type TimeRange = { start: string; end: string }

const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
const BREAK_MINUTES = 60
const LAST_MINUTE = 23 * 60 + 45

const byStart = (a: TimeRange, b: TimeRange) => a.start.localeCompare(b.start)

/** Seven lists of times, Monday first, each in time order. */
export function toWeek(blocks: HoursBlock[]): TimeRange[][] {
  return SHORT_DAYS.map((_, day) =>
    blocks
      .filter((b) => b.weekday === day)
      .map((b) => ({ start: b.start_time, end: b.end_time }))
      .sort(byStart),
  )
}

export function fromWeek(week: TimeRange[][]): HoursBlock[] {
  return week.flatMap((ranges, weekday) =>
    [...ranges].sort(byStart).map((r) => ({ weekday, start_time: r.start, end_time: r.end })),
  )
}

/** Split the longest time with a one-hour break in its middle, on the hour. Null if too short. */
export function withBreak(ranges: TimeRange[]): TimeRange[] | null {
  if (ranges.length === 0) return null
  const longest = ranges.reduce((a, b) =>
    toMinutes(b.end) - toMinutes(b.start) > toMinutes(a.end) - toMinutes(a.start) ? b : a,
  )
  const start = toMinutes(longest.start)
  const end = toMinutes(longest.end)
  const middle = start + (end - start - BREAK_MINUTES) / 2
  const breakStart = Math.floor(middle / 60) * 60
  if (breakStart - start < 60 || end - (breakStart + BREAK_MINUTES) < 60) return null
  const split = [
    { start: longest.start, end: toTime(breakStart) },
    { start: toTime(breakStart + BREAK_MINUTES), end: longest.end },
  ]
  return [...ranges.filter((r) => r !== longest), ...split].sort(byStart)
}

/** Add two hours after a one-hour gap, or a normal day if empty. Null if the day has no room. */
export function addTime(ranges: TimeRange[]): TimeRange[] | null {
  if (ranges.length === 0) return [{ start: '09:00', end: '17:00' }]
  const last = Math.max(...ranges.map((r) => toMinutes(r.end)))
  const start = last + BREAK_MINUTES
  if (start + 120 > LAST_MINUTE) return null
  return [...ranges, { start: toTime(start), end: toTime(start + 120) }].sort(byStart)
}

/** The gaps between times, such as "12:00 pm to 1:00 pm". */
export function breaksIn(ranges: TimeRange[]): string[] {
  if (problemIn(ranges)) return [] // gaps between wrong times would mislead
  const sorted = [...ranges].sort(byStart)
  return sorted
    .slice(1)
    .map((next, n) => [sorted[n].end, next.start])
    .filter(([end, start]) => end && start && toMinutes(start) > toMinutes(end))
    .map(([end, start]) => `${formatMinutes(toMinutes(end))} to ${formatMinutes(toMinutes(start))}`)
}

/** A message for the first problem in one day's times, or null if they are fine. */
export function problemIn(ranges: TimeRange[]): string | null {
  if (ranges.some((r) => !r.start || !r.end)) return 'Fill in every start and end time.'
  if (ranges.some((r) => toMinutes(r.start) % 15 || toMinutes(r.end) % 15)) {
    return 'Use times on the quarter hour, such as 9:15.'
  }
  if (ranges.some((r) => r.end <= r.start)) return 'An end time must be after its start time.'
  const sorted = [...ranges].sort(byStart)
  if (sorted.slice(1).some((next, n) => next.start < sorted[n].end)) {
    return 'Times overlap. Remove one, or change them.'
  }
  return null
}
