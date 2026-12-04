import { expect, test } from 'vitest'
import { addTime, breaksIn, describeDay, describeWeek, fromWeek, problemIn, toWeek, withBreak } from './hours'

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

const range = (start: string, end: string) => ({ start, end })

test('turns blocks into seven days, and back', () => {
  const blocks = [block(0, '13:00', '17:00'), block(0, '09:00', '12:00'), block(2, '10:00', '11:00')]

  const week = toWeek(blocks)

  expect(week).toHaveLength(7)
  expect(week[0].map(({ start, end }) => [start, end])).toEqual([['09:00', '12:00'], ['13:00', '17:00']])
  expect(week[1]).toEqual([])
  expect(fromWeek(week)).toEqual([
    block(0, '09:00', '12:00'), block(0, '13:00', '17:00'), block(2, '10:00', '11:00'),
  ])
})

test('a break is cut out of the middle of the day, on the hour', () => {
  expect(withBreak([range('09:00', '17:00')])).toEqual([range('09:00', '12:00'), range('13:00', '17:00')])
  expect(withBreak([range('13:00', '17:00')])).toEqual([range('13:00', '14:00'), range('15:00', '17:00')])
  // The longest time is split, and the others stay.
  expect(withBreak([range('08:00', '09:00'), range('10:00', '18:00')])).toEqual([
    range('08:00', '09:00'), range('10:00', '13:00'), range('14:00', '18:00'),
  ])
})

test('no break when there is not enough time either side', () => {
  expect(withBreak([range('09:00', '11:00')])).toBeNull()
  expect(withBreak([])).toBeNull()
})

test('extra time starts after the last, if the day has room', () => {
  expect(addTime([])).toEqual([range('09:00', '17:00')])
  expect(addTime([range('09:00', '12:00')])).toEqual([range('09:00', '12:00'), range('13:00', '15:00')])
  expect(addTime([range('20:00', '23:00')])).toBeNull()
})

test('breaks are the gaps between times', () => {
  expect(breaksIn([range('13:00', '17:00'), range('09:00', '12:00')])).toEqual(['12:00 pm to 1:00 pm'])
  expect(breaksIn([range('09:00', '17:00')])).toEqual([])
})

test('problems in a day are explained', () => {
  expect(problemIn([range('09:00', '12:00'), range('13:00', '17:00')])).toBeNull()
  expect(problemIn([range('09:00', '09:00')])).toBe('An end time must be after its start time.')
  expect(problemIn([range('', '12:00')])).toBe('Fill in every start and end time.')
  expect(problemIn([range('09:10', '12:00')])).toBe('Use times on the quarter hour, such as 9:15.')
  expect(problemIn([range('09:00', '12:00'), range('11:00', '13:00')])).toBe('Times overlap. Remove one, or change them.')
  // Touching times are allowed, such as two rooms in a row.
  expect(problemIn([range('09:00', '12:00'), range('12:00', '13:00')])).toBeNull()
})

test('no breaks are shown while a day has a problem', () => {
  expect(breaksIn([range('09:00', '08:00'), range('13:00', '17:00')])).toEqual([])
  expect(breaksIn([range('09:00', '12:00'), range('11:00', '13:00')])).toEqual([])
})
