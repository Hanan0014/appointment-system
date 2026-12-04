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
