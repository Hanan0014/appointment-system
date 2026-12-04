import type { Page } from '@playwright/test'
import {
  breakApi, call, doctorId, expect, FRIDAY, MONDAY, OFFLINE, SATURDAY, test, TUESDAY, WEDNESDAY,
} from './fixtures'

const column = (page: Page, doctor: string) => page.getByRole('region', { name: doctor, exact: true })
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const details = (page: Page) => page.getByRole('dialog', { name: 'Appointment details' })
const summary = (page: Page) => page.getByRole('definition')

/** Open the doctor's first appointment of the day. */
async function open(page: Page, doctor: string) {
  await column(page, doctor).getByRole('button', { name: /(Booked|Completed|Cancelled)$/ }).first().click()
  await expect(details(page)).toBeVisible()
  return details(page)
}

test('shows each doctor with their hours and a count', async ({ signedIn: page }) => {
  await page.goto('/')
  for (const doctor of ['Dr Chen', 'Dr Perera', 'Dr Rossi', 'Dr Wilson']) {
    await expect(column(page, doctor)).toBeVisible()
  }
  await expect(page.getByText('Working 9:00 am to 12:00 pm, 1:00 pm to 5:00 pm')).toBeVisible()
  await expect(page.getByText('0 appointments')).toBeVisible() // Dr Rossi, today
  await expect(summary(page)).toHaveText(['3', '0', '0'])
})

test('previous, next and today buttons', async ({ signedIn: page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Today' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(title(page)).toHaveText('Wednesday, 9 December 2026')
  await page.getByRole('button', { name: 'Today' }).click()
  await expect(title(page)).toHaveText('Tuesday, 8 December 2026')
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(title(page)).toHaveText('Monday, 7 December 2026')
  await page.goBack()
  await expect(title(page)).toHaveText('Tuesday, 8 December 2026')
})

test('date picker', async ({ signedIn: page }) => {
  await page.goto('/')
  await page.getByLabel('Date').fill(FRIDAY)
  await expect(title(page)).toHaveText('Friday, 11 December 2026')
  await page.getByLabel('Date').fill('') // clearing it must not break the page
  await expect(title(page)).toHaveText('Friday, 11 December 2026')
})

test('doctor filter', async ({ signedIn: page }) => {
  await page.goto('/')
  await page.getByLabel('Show').selectOption('Dr Rossi')
  await expect(column(page, 'Dr Rossi')).toBeVisible()
  await expect(column(page, 'Dr Wilson')).toHaveCount(0)
  await page.getByLabel('Show').selectOption('All doctors')
  await expect(column(page, 'Dr Wilson')).toBeVisible()
})

for (const query of ['?date=abc', '?date=2026-02-31', '?date=9999-12-31', '?doctor=abc']) {
  test(`a bad address ${query} shows today`, async ({ signedIn: page }) => {
    await page.goto(`/${query}`)
    await expect(title(page)).toHaveText('Tuesday, 8 December 2026')
    await expect(column(page, 'Dr Wilson')).toBeVisible()
  })
}

test('a weekend shows nobody working and nothing to click', async ({ signedIn: page }) => {
  await page.goto(`/?date=${SATURDAY}`)
  await expect(page.getByText('Not working today')).toHaveCount(4)
  await expect(page.getByRole('button', { name: /^Book \d/ })).toHaveCount(0)
})

test('earlier times today and past days cannot be clicked', async ({ signedIn: page }) => {
  await page.goto(`/?date=${TUESDAY}`)
  const wilson = column(page, 'Dr Wilson')
  await expect(wilson.getByRole('button', { name: 'Book 10:30 am with Dr Wilson' })).toBeVisible()
  await expect(wilson.getByRole('button', { name: 'Book 9:45 am with Dr Wilson' })).toHaveCount(0)
  await page.goto(`/?date=${MONDAY}`)
  await expect(column(page, 'Dr Wilson')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Book \d/ })).toHaveCount(0)
})

test('clicking a free time books it', async ({ signedIn: page }) => {
  await page.goto(`/?date=${FRIDAY}`)
  await column(page, 'Dr Rossi').getByRole('button', { name: 'Book 2:15 pm with Dr Rossi' }).click()
  const dialog = page.getByRole('dialog', { name: 'Book appointment' })
  await expect(dialog.getByLabel('Doctor', { exact: true })).toHaveValue(String(4))
  await expect(dialog.getByRole('button', { name: '2:15 pm', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByLabel('Search patients').fill('Hiro')
  await dialog.getByRole('button', { name: /Hiro Tanaka/ }).click()
  await dialog.getByLabel('Reason').fill('Knee check')
  await dialog.getByRole('button', { name: 'Book', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Booked: Hiro Tanaka with Dr Rossi')
  await expect(column(page, 'Dr Rossi').getByRole('button', { name: '2:15 pm Hiro Tanaka, Booked' })).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByRole('status')).toBeEmpty()
})

test('details show who booked it, and close with the X', async ({ signedIn: page }) => {
  await page.goto(`/?date=${TUESDAY}`)
  const dialog = await open(page, 'Dr Wilson')
  await expect(dialog).toContainText('Amara Jones')
  await expect(dialog).toContainText('Tuesday, 8 December 2026')
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
  await expect(details(page)).toHaveCount(0)
})

test('cancel asks first, and Keep it changes nothing', async ({ signedIn: page }) => {
  await page.goto(`/?date=${TUESDAY}`)
  const dialog = await open(page, 'Dr Wilson')
  await dialog.getByRole('button', { name: 'Cancel appointment' }).click()
  await expect(dialog).toContainText('Cancel this appointment?')
  await dialog.getByRole('button', { name: 'Keep it' }).click()
  await expect(dialog.getByRole('button', { name: 'Cancel appointment' })).toBeVisible()
})

test('a cancelled appointment frees its time and has no more actions', async ({ signedIn: page }) => {
  await page.goto(`/?date=${TUESDAY}`)
  const dialog = await open(page, 'Dr Wilson')
  await dialog.getByRole('button', { name: 'Cancel appointment' }).click()
  await dialog.getByRole('button', { name: 'Yes, cancel it' }).click()
  await expect(page.getByRole('status')).toContainText('Cancelled: Amara Jones with Dr Wilson.')
  await expect(summary(page)).toHaveText(['2', '0', '1'])
  const again = await open(page, 'Dr Wilson')
  await expect(again).toContainText('Cancelled')
  await expect(again).toContainText('Last changed by Reception.')
  await expect(again.getByRole('button')).toHaveText([''])  // only the close button
})

test('a past appointment can be completed', async ({ signedIn: page }) => {
  await page.goto(`/?date=${MONDAY}`)
  const dialog = await open(page, 'Dr Perera')
  await dialog.getByRole('button', { name: 'Mark completed' }).click()
  await expect(page.getByRole('status')).toContainText('Completed: Nimal Silva with Dr Perera.')
  await expect(column(page, 'Dr Perera').getByRole('button', { name: /Completed$/ })).toBeVisible()
})

test('a future appointment cannot be completed', async ({ signedIn: page }) => {
  await page.goto(`/?date=${WEDNESDAY}`)
  const dialog = await open(page, 'Dr Wilson')
  await expect(dialog.getByRole('button', { name: 'Reschedule' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Mark completed' })).toHaveCount(0)
})

for (const [action, buttons] of [
  ['completing', ['Mark completed']],
  ['cancelling', ['Cancel appointment', 'Yes, cancel it']],
] as const) {
  test(`${action} something a colleague just cancelled explains why`, async ({
    signedIn: page, request, token,
  }) => {
    await page.goto(`/?date=${MONDAY}`)
    const dialog = await open(page, 'Dr Wilson')
    const list = await call(request, token, 'GET', `/appointments?date=${MONDAY}`)
    const id = list.find((a: { doctor_name: string }) => a.doctor_name === 'Dr Wilson').id
    await call(request, token, 'POST', `/appointments/${id}/cancel`)
    for (const name of buttons) await dialog.getByRole('button', { name, exact: true }).click()
    await expect(dialog.getByRole('alert')).toHaveText('This appointment is already cancelled.')
    await expect(dialog).toContainText('Cancelled')
  })

  test(`${action} without a connection shows a message and can be repeated`, async ({
    signedIn: page,
  }) => {
    await page.goto(`/?date=${MONDAY}`)
    const dialog = await open(page, 'Dr Wilson')
    await breakApi(page, /\/appointments\/\d+\/(cancel|complete)$/)
    for (const name of buttons) await dialog.getByRole('button', { name, exact: true }).click()
    await expect(dialog.getByRole('alert')).toHaveText(OFFLINE)
    await page.unrouteAll()
    for (const name of buttons) await dialog.getByRole('button', { name, exact: true }).click()
    await expect(page.getByRole('status')).toContainText(action === 'completing' ? 'Completed' : 'Cancelled')
  })
}

test('an inactive doctor shows only on days with appointments', async ({
  signedIn: page, request, token,
}) => {
  const id = await doctorId(request, token, 'Dr Wilson')
  await call(request, token, 'PATCH', `/doctors/${id}`, { active: false })
  await page.goto(`/?date=${TUESDAY}`)
  await expect(page.getByText('Dr Wilson (inactive)')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Book \d.+Dr Wilson$/ })).toHaveCount(0)
  await page.goto(`/?date=${SATURDAY}`)
  await expect(column(page, 'Dr Chen')).toBeVisible()
  await expect(column(page, 'Dr Wilson')).toHaveCount(0)
})
