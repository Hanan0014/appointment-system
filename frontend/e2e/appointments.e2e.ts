import type { Page } from '@playwright/test'
import {
  breakApi, call, doctorId, expect, FRIDAY, MONDAY, OFFLINE, SATURDAY, test, TUESDAY, WEDNESDAY,
} from './fixtures'

const column = (page: Page, doctor: string) => page.getByRole('region', { name: doctor, exact: true })
const card = (page: Page, doctor: string) => column(page, doctor).getByRole('listitem').first()
const title = (page: Page) => page.getByRole('heading', { level: 1 })

test('shows a column for each doctor', async ({ signedIn: page }) => {
  await page.goto('/')
  for (const doctor of ['Dr Chen', 'Dr Perera', 'Dr Rossi', 'Dr Wilson']) {
    await expect(column(page, doctor)).toBeVisible()
  }
  await expect(column(page, 'Dr Rossi')).toContainText('No appointments')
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

test('a weekend shows no appointments', async ({ signedIn: page }) => {
  await page.goto(`/?date=${SATURDAY}`)
  await expect(page.getByText('No appointments')).toHaveCount(4)
})

test('cancel asks first, and Keep it changes nothing', async ({ signedIn: page }) => {
  await page.goto(`/?date=${TUESDAY}`)
  const item = card(page, 'Dr Wilson')
  await item.getByRole('button', { name: 'Cancel' }).click()
  await expect(item).toContainText('Cancel this appointment?')
  await item.getByRole('button', { name: 'Keep it' }).click()
  await expect(item).toContainText('booked')
})

test('a cancelled appointment has no more actions', async ({ signedIn: page }) => {
  await page.goto(`/?date=${TUESDAY}`)
  const item = card(page, 'Dr Wilson')
  await item.getByRole('button', { name: 'Cancel' }).click()
  await item.getByRole('button', { name: 'Yes, cancel it' }).click()
  await expect(item).toContainText('cancelled')
  await expect(item.getByRole('button')).toHaveCount(0)
})

test('a past appointment can be completed', async ({ signedIn: page }) => {
  await page.goto(`/?date=${MONDAY}`)
  const item = card(page, 'Dr Perera')
  await item.getByRole('button', { name: 'Mark completed' }).click()
  await expect(item).toContainText('completed')
  await expect(item.getByRole('button')).toHaveCount(0)
})

test('a future appointment cannot be completed', async ({ signedIn: page }) => {
  await page.goto(`/?date=${WEDNESDAY}`)
  await expect(page.getByRole('button', { name: 'Reschedule' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark completed' })).toHaveCount(0)
})

for (const [action, buttons] of [
  ['completing', ['Mark completed']],
  ['cancelling', ['Cancel', 'Yes, cancel it']],
] as const) {
  test(`${action} something a colleague just cancelled explains why`, async ({
    signedIn: page, request, token,
  }) => {
    await page.goto(`/?date=${MONDAY}`)
    const item = card(page, 'Dr Wilson')
    await expect(item).toBeVisible()
    const list = await call(request, token, 'GET', `/appointments?date=${MONDAY}`)
    const id = list.find((a: { doctor_name: string }) => a.doctor_name === 'Dr Wilson').id
    await call(request, token, 'POST', `/appointments/${id}/cancel`)
    for (const name of buttons) await item.getByRole('button', { name, exact: true }).click()
    await expect(item.getByRole('alert')).toHaveText('This appointment is already cancelled.')
    await expect(item.getByRole('button')).toHaveCount(0)
  })

  test(`${action} without a connection shows a message and can be repeated`, async ({
    signedIn: page,
  }) => {
    await page.goto(`/?date=${MONDAY}`)
    const item = card(page, 'Dr Wilson')
    await breakApi(page, /\/appointments\/\d+\/(cancel|complete)$/)
    for (const name of buttons) await item.getByRole('button', { name, exact: true }).click()
    await expect(item.getByRole('alert')).toHaveText(OFFLINE)
    await page.unrouteAll()
    for (const name of buttons) await item.getByRole('button', { name, exact: true }).click()
    await expect(item).toContainText(action === 'completing' ? 'completed' : 'cancelled')
  })
}

test('an inactive doctor shows only on days with appointments', async ({
  signedIn: page, request, token,
}) => {
  const id = await doctorId(request, token, 'Dr Wilson')
  await call(request, token, 'PATCH', `/doctors/${id}`, { active: false })
  await page.goto(`/?date=${TUESDAY}`)
  await expect(column(page, 'Dr Wilson')).toContainText('(inactive)')
  await page.goto(`/?date=${SATURDAY}`)
  await expect(column(page, 'Dr Chen')).toBeVisible()
  await expect(column(page, 'Dr Wilson')).toHaveCount(0)
})
