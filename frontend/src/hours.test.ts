import { expect, test } from 'vitest'
import { describeDay, describeWeek } from './hours'

const block = (weekday: number, start_time: string, end_time: string) => ({
  weekday, start_time, end_time,
})

test('describes one day, in time order', () => {
  expect(describeDay([block(0, '13:00', '17:00'), block(0, '09:00', '12:00')])).toBe(
    '9:00 am to 12:00 pm, 1:00 pm to 5:00 pm',
  )
  expect(describeDay([])).toBe('')
})

test('groups days with the same hours', () => {
  const weekdays = [0, 1, 2, 3, 4].map((d) => block(d, '09:00', '17:00'))
  expect(describeWeek(weekdays)).toEqual(['Mon to Fri: 9:00 am to 5:00 pm'])
  expect(describeWeek([...weekdays, block(5, '09:00', '12:00')])).toEqual([
    'Mon to Fri: 9:00 am to 5:00 pm',
    'Sat: 9:00 am to 12:00 pm',
  ])
  expect(describeWeek([block(0, '09:00', '10:00'), block(2, '09:00', '10:00')])).toEqual([
    'Mon: 9:00 am to 10:00 am',
    'Wed: 9:00 am to 10:00 am',
  ])
  expect(describeWeek([])).toEqual([])
})
