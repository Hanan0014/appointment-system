import type { Page } from '@playwright/test'
import { breakApi, expect, OFFLINE, test } from './fixtures'

const WILSON = '/doctors/2' // the seed adds Dr Perera, Dr Wilson, Dr Chen, Dr Rossi in that order
const day = (page: Page, label: string) => page.getByRole('region', { name: label, exact: true })
const editor = (page: Page) => page.getByRole('form', { name: 'Weekly working hours' })
const save = (page: Page) => editor(page).getByRole('button', { name: 'Save hours' })
const weekTitle = (page: Page) => page.getByRole('heading', { level: 2 }).first()

async function saved(page: Page) {
  await save(page).click()
  await expect(editor(page).getByRole('status')).toHaveText('Hours saved.')
}

test('View schedule opens a doctor’s week', async ({ signedIn: page }) => {
  await page.goto('/doctors')
  await page.getByRole('listitem', { name: 'Dr Wilson' }).getByRole('link', { name: 'View schedule' }).click()
  await expect(page).toHaveURL(WILSON)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dr Wilson')
  // The Doctors section stays highlighted on a doctor's own page.
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Doctors' })).toHaveAttribute('class', /bg-white/)
  await expect(weekTitle(page)).toHaveText('7 December to 13 December 2026')
  await expect(day(page, 'Tuesday, 8 December 2026')).toBeVisible()
  await expect(page.getByText('Today', { exact: true })).toBeVisible()
  await expect(page.getByText('Not working', { exact: true })).toHaveCount(4) // weekend, grid and editor
  await page.getByRole('link', { name: 'All doctors' }).click()
  await expect(page).toHaveURL('/doctors')
})

test('previous, next and this week', async ({ signedIn: page }) => {
  await page.goto(WILSON)
  await expect(page.getByRole('button', { name: 'This week' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(weekTitle(page)).toHaveText('14 December to 20 December 2026')
  await page.getByRole('button', { name: 'This week' }).click()
  await expect(weekTitle(page)).toHaveText('7 December to 13 December 2026')
  await page.getByRole('button', { name: 'Previous week' }).click()
  await expect(weekTitle(page)).toHaveText('30 November to 6 December 2026')
})

test('a bad week shows this week, and an unknown doctor says so', async ({ signedIn: page }) => {
  await page.goto(`${WILSON}?week=nonsense`)
  await expect(weekTitle(page)).toHaveText('7 December to 13 December 2026')
  await page.goto('/doctors/999')
  await expect(page.getByText('This doctor was not found.')).toBeVisible()
  await page.getByRole('link', { name: 'Back to all doctors' }).click()
  await expect(page).toHaveURL('/doctors')
})

test('a failed load can be tried again', async ({ signedIn: page }) => {
  await breakApi(page, /\/appointments\?/)
  await page.goto(WILSON)
  await expect(page.getByRole('alert')).toContainText(OFFLINE)
  await page.unrouteAll()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(day(page, 'Monday, 7 December 2026')).toBeVisible()
})

test('clicking a free time books with this doctor', async ({ signedIn: page }) => {
  await page.goto(WILSON)
  const friday = day(page, 'Friday, 11 December 2026')
  await friday.getByRole('button', { name: 'Book 2:15 pm on Friday, 11 December 2026' }).click()
  const dialog = page.getByRole('dialog', { name: 'Book appointment' })
  await expect(dialog.getByLabel('Doctor', { exact: true })).toHaveValue('2')
  await expect(dialog.getByRole('button', { name: '2:15 pm', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByLabel('Search patients').fill('Hiro')
  await dialog.getByRole('button', { name: /Hiro Tanaka/ }).click()
  await dialog.getByLabel('Description').fill('Check')
  await dialog.getByRole('button', { name: 'Book', exact: true }).click()
  await expect(page.getByRole('status').last()).toContainText('Booked: Hiro Tanaka with Dr Wilson')
  await expect(friday.getByRole('button', { name: '2:15 pm Hiro Tanaka, Booked' })).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss' }).click()
})

test('the booking form here works like everywhere else', async ({ signedIn: page }) => {
  await page.goto(WILSON)
  await page.getByRole('button', { name: 'Book with this doctor' }).click()
  const dialog = page.getByRole('dialog', { name: 'Book appointment' })
  await dialog.getByLabel('Doctor', { exact: true }).selectOption('Dr Chen, Dermatology')
  await dialog.getByLabel('Date', { exact: true }).fill('2026-12-11')
  await dialog.getByLabel('Duration').selectOption('15 minutes')
  await dialog.getByRole('button', { name: '2:45 pm', exact: true }).click()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Book with this doctor' }).click()
  await dialog.getByRole('link', { name: 'Patients page' }).click()
  await expect(page).toHaveURL('/patients')
})

test('earlier times today and past days are not offered', async ({ signedIn: page }) => {
  await page.goto(WILSON)
  const today = day(page, 'Tuesday, 8 December 2026')
  await expect(today.getByRole('button', { name: /^Book 10:30 am/ })).toBeVisible()
  await expect(today.getByRole('button', { name: /^Book 9:45 am/ })).toHaveCount(0)
  await expect(day(page, 'Monday, 7 December 2026').getByRole('button', { name: /^Book / })).toHaveCount(0)
})

test('appointments open, and the book button picks this doctor', async ({ signedIn: page }) => {
  await page.goto(WILSON)
  await day(page, 'Tuesday, 8 December 2026').getByRole('button', { name: /Amara Jones, Booked$/ }).click()
  const details = page.getByRole('dialog', { name: 'Appointment details' })
  await details.getByRole('button', { name: 'Cancel appointment' }).click()
  await details.getByRole('button', { name: 'Yes, cancel it' }).click()
  await expect(page.getByRole('status').last()).toContainText('Cancelled: Amara Jones with Dr Wilson.')
  await page.getByRole('button', { name: 'Book with this doctor' }).click()
  const dialog = page.getByRole('dialog', { name: 'Book appointment' })
  await expect(dialog.getByLabel('Doctor', { exact: true })).toHaveValue('2')
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
})

test('an inactive doctor cannot be booked from their schedule', async ({ signedIn: page, request, token }) => {
  const { API } = await import('./fixtures')
  await request.patch(`${API}/doctors/2`, { headers: { Authorization: `Bearer ${token}` }, data: { active: false } })
  await page.goto(WILSON)
  await expect(page.getByText('Inactive', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Book with this doctor' })).toBeDisabled()
  await expect(page.getByRole('button', { name: /^Book \d/ })).toHaveCount(0)
})

// Working hours

test('a break splits the day, and free times follow', async ({ signedIn: page }) => {
  await page.goto(WILSON)
  await expect(save(page)).toBeDisabled() // nothing to save yet
  await editor(page).getByRole('button', { name: 'Add a break on Wednesday' }).click()
  await expect(editor(page)).toContainText('Break 12:00 pm to 1:00 pm')
  await expect(editor(page).getByText('Unsaved changes')).toBeVisible()
  await saved(page)
  const wednesday = day(page, 'Wednesday, 9 December 2026')
  await expect(wednesday.page().getByText('9:00 am to 12:00 pm, 1:00 pm to 5:00 pm', { exact: true })).toBeVisible()
  await expect(wednesday.getByRole('button', { name: /^Book 12:15 pm/ })).toHaveCount(0)
  await expect(wednesday.getByRole('button', { name: /^Book 1:00 pm/ })).toBeVisible()
  await page.reload()
  await expect(editor(page).getByLabel('Wednesday end 1')).toHaveValue('12:00')
})

test('a day can be turned on, given extra time, and turned off', async ({ signedIn: page }) => {
  await page.goto(WILSON)
  await editor(page).getByLabel('Saturday', { exact: true }).check()
  await expect(editor(page).getByLabel('Saturday end 1')).toHaveValue('17:00')
  await editor(page).getByRole('button', { name: 'Add time on Saturday' }).click()
  await expect(editor(page).getByLabel('Saturday start 2')).toHaveValue('18:00')
  await editor(page).getByRole('button', { name: 'Remove Saturday time 2' }).click()
  await editor(page).getByLabel('Monday', { exact: true }).uncheck()
  await saved(page)
  await expect(page.getByText('Tue to Sat: 9:00 am to 5:00 pm')).toBeVisible()
  await editor(page).getByRole('button', { name: 'Remove Saturday time 1' }).click()
  await expect(editor(page).getByText('Not working', { exact: true })).toHaveCount(3)
})

test('a break needs time either side, and extra time needs room', async ({ signedIn: page }) => {
  await page.goto(WILSON)
  await editor(page).getByLabel('Thursday end 1').fill('10:00')
  await expect(editor(page).getByRole('button', { name: 'Add a break on Thursday' })).toBeDisabled()
  await editor(page).getByLabel('Thursday end 1').fill('23:00')
  await expect(editor(page).getByRole('button', { name: 'Add time on Thursday' })).toBeDisabled()
})

for (const [field, value, message] of [
  ['Wednesday end 1', '08:00', 'Wednesday: An end time must be after its start time.'],
  ['Wednesday start 1', '', 'Wednesday: Fill in every start and end time.'],
  ['Wednesday start 1', '09:10', 'Wednesday: Use times on the quarter hour, such as 9:15.'],
]) {
  test(`"${value}" in ${field} is explained and not sent`, async ({ signedIn: page }) => {
    let sent = 0
    page.on('request', (r) => r.method() === 'PUT' && sent++)
    await page.goto(WILSON)
    await editor(page).getByLabel(field).fill(value)
    await save(page).click()
    const summary = editor(page).getByRole('alert')
    await expect(summary).toContainText('There is a problem')
    await expect(summary).toBeFocused()
    await summary.getByRole('link', { name: message }).click()
    await expect(page).toHaveURL(/#hours-wednesday$/)
    await expect(editor(page).locator('#hours-wednesday')).toContainText(message.split(': ')[1])
    expect(sent).toBe(0)
  })
}

test('overlapping times are explained', async ({ signedIn: page }) => {
  await page.goto(WILSON)
  await editor(page).getByRole('button', { name: 'Add time on Tuesday' }).click()
  await editor(page).getByLabel('Tuesday start 2').fill('16:00')
  await save(page).click()
  const link = editor(page).getByRole('link', { name: 'Tuesday: Times overlap. Remove one, or change them.' })
  await link.click()
  await expect(page).toHaveURL(/#hours-tuesday$/)
})

test('a failed save keeps the changes and can be repeated', async ({ signedIn: page }) => {
  await page.goto(WILSON)
  await editor(page).getByLabel('Friday end 1').fill('16:00')
  await breakApi(page, '**/working-hours', 500)
  await save(page).click()
  await expect(editor(page).getByRole('alert')).toContainText('Something went wrong (500)')
  await expect(editor(page).getByLabel('Friday end 1')).toHaveValue('16:00')
  await page.unrouteAll()
  await saved(page)
})
