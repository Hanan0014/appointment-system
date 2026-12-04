import { expect, test } from 'vitest'
import {
  addDays,
  formatClinicDate,
  formatClinicTime,
  formatDay,
  formatMinutes,
  toMinutes,
  clinicMinutes,
  ageOn,
  mondayOf,
  isDate,
  todayInClinic,
} from './time'

test('shows Melbourne time in summer and winter', () => {
  expect(formatClinicTime('2026-12-06T22:00:00Z')).toBe('9:00 am')
  expect(formatClinicTime('2026-07-05T23:00:00Z')).toBe('9:00 am')
  expect(formatClinicTime('2026-12-07T01:00:00Z')).toBe('12:00 pm')
})

test('shows the Melbourne date, not the UTC date', () => {
  expect(formatClinicDate('2026-12-06T22:00:00Z')).toBe('Monday, 7 December 2026')
})

test('uses plain spaces, so text can be compared and searched', () => {
  expect(formatClinicTime('2026-12-06T22:00:00Z')).toMatch(/^[\x20-\x7e]+$/)
})

test('today changes at midnight in Melbourne', () => {
  expect(todayInClinic(new Date('2026-12-06T12:59:59Z'))).toBe('2026-12-06')
  expect(todayInClinic(new Date('2026-12-06T13:00:00Z'))).toBe('2026-12-07')
})

test('adds days across months, years and clock changes', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
  expect(addDays('2027-04-03', 1)).toBe('2027-04-04')
  expect(addDays('2027-04-04', 1)).toBe('2027-04-05')
  expect(addDays('2026-10-04', 1)).toBe('2026-10-05')
  expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
})

test('spells out a calendar date without moving it', () => {
  expect(formatDay('2026-12-07')).toBe('Monday, 7 December 2026')
  expect(formatDay('2026-07-06')).toBe('Monday, 6 July 2026')
})

test('accepts only real dates the API supports', () => {
  expect(isDate('2026-12-07')).toBe(true)
  for (const bad of ['', 'abc', '2026-02-31', '1999-12-31', '2101-01-01', '20261-01-01']) {
    expect(isDate(bad)).toBe(false)
  }
})

test('clinic minutes are Melbourne time, in summer and winter', () => {
  expect(clinicMinutes('2026-12-06T22:15:00Z')).toBe(555)
  expect(clinicMinutes('2026-07-05T23:00:00Z')).toBe(540)
  expect(clinicMinutes('2026-12-07T13:00:00Z')).toBe(0)
})

test('minutes are shown as clock times', () => {
  expect([0, 555, 720, 1035].map(formatMinutes)).toEqual([
    '12:00 am', '9:15 am', '12:00 pm', '5:15 pm',
  ])
  expect(toMinutes('09:15')).toBe(555)
})

test('age counts a birthday only once it has passed', () => {
  expect(ageOn('1990-12-08', '2026-12-07')).toBe(35)
  expect(ageOn('1990-12-08', '2026-12-08')).toBe(36)
  expect(ageOn('2000-02-29', '2026-03-01')).toBe(26)
})

test('a week starts on Monday', () => {
  expect(mondayOf('2026-12-07')).toBe('2026-12-07')
  expect(mondayOf('2026-12-10')).toBe('2026-12-07')
  expect(mondayOf('2026-12-13')).toBe('2026-12-07')
  expect(mondayOf('2027-01-01')).toBe('2026-12-28')
})
