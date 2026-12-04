import type { Page } from '@playwright/test'
import {
  breakApi, call, doctorId, expect, FRIDAY, MONDAY, OFFLINE, SATURDAY, test, TUESDAY, WEDNESDAY,
} from './fixtures'

const list = (page: Page) => page.getByRole('list', { name: 'Appointments' })
/** The doctor's appointment cards on the day's list. */
const cards = (page: Page, doctor: string) =>
  list(page).getByRole('button', { name: new RegExp(` with ${doctor}, `) })
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const details = (page: Page) => page.getByRole('dialog', { name: 'Appointment details' })
const summary = (page: Page) => page.getByRole('definition')

/** Open the doctor's first appointment of the day. */
async function open(page: Page, doctor: string) {
  await cards(page, doctor).first().click()
  await expect(details(page)).toBeVisible()
  return details(page)
}

test('shows the day as cards in time order', async ({ signedIn: page }) => {
  await page.goto(`/?date=${TUESDAY}`)
  await expect(list(page).getByRole('button')).toHaveCount(3)
  const names = await list(page).getByRole('button').evaluateAll((all) =>
    all.map((b) => b.getAttribute('aria-label')),
  )
  expect(names).toHaveLength(3)
  const minutes = names.map((name) => {
    const [, hour, minute, half] = name!.match(/^(\d+):(\d\d) ([ap]m)/)!
    return ((Number(hour) % 12) + (half === 'pm' ? 12 : 0)) * 60 + Number(minute)
  })
  expect(minutes).toEqual([...minutes].sort((a, b) => a - b))
  await expect(list(page)).toContainText('Dr Wilson, GP')
  await expect(list(page)).toContainText('30 min')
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
  await expect(cards(page, 'Dr Wilson')).toHaveCount(0)
  await expect(page.getByText('No appointments on this day.')).toBeVisible() // Dr Rossi has none today
  await page.getByLabel('Show').selectOption('All doctors')
  await expect(cards(page, 'Dr Wilson')).toHaveCount(1)
})

for (const query of ['?date=abc', '?date=2026-02-31', '?date=9999-12-31', '?doctor=abc']) {
  test(`a bad address ${query} shows today`, async ({ signedIn: page }) => {
    await page.goto(`/${query}`)
    await expect(title(page)).toHaveText('Tuesday, 8 December 2026')
    await expect(list(page)).toBeVisible()
  })
}

test('a day with no appointments says so', async ({ signedIn: page }) => {
  await page.goto(`/?date=${SATURDAY}`)
  await expect(page.getByText('No appointments on this day.')).toBeVisible()
  await expect(summary(page)).toHaveText(['0', '0', '0'])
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
  await expect(cards(page, 'Dr Perera')).toHaveAccessibleName(/Completed$/)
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

test('an inactive doctor’s appointments are still listed', async ({
  signedIn: page, request, token,
}) => {
  const id = await doctorId(request, token, 'Dr Wilson')
  await call(request, token, 'PATCH', `/doctors/${id}`, { active: false })
  await page.goto(`/?date=${TUESDAY}`)
  await expect(cards(page, 'Dr Wilson')).toHaveCount(1)
})

test('a confirmation never stops a click on what is underneath', async ({ signedIn: page }) => {
  await page.goto(`/?date=${TUESDAY}`)
  const first = page.getByRole('list', { name: 'Appointments' }).getByRole('button').first()
  await first.click()
  const details = page.getByRole('dialog', { name: 'Appointment details' })
  await details.getByRole('button', { name: 'Cancel appointment' }).click()
  await details.getByRole('button', { name: 'Yes, cancel it' }).click()
  await expect(page.getByRole('status')).not.toBeEmpty()
  // Ask the browser what a click on the message's text would reach.
  const box = (await page.getByRole('status').locator('p').boundingBox())!
  const reached = await page.evaluate(
    ([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('[role=status]')),
    [box.x + 5, box.y + 5],
  )
  expect(reached, 'the message caught the click').toBe(false)
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByRole('status')).toBeEmpty()
})
