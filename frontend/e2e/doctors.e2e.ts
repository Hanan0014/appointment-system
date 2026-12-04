import type { Page } from '@playwright/test'
import { breakApi, expect, FRIDAY, OFFLINE, test } from './fixtures'

const item = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true })
const newForm = (page: Page) => page.getByRole('region', { name: 'New doctor' })
const button = (page: Page, doctor: string, name: string) =>
  item(page, doctor).getByRole('button', { name, exact: true })

async function openHours(page: Page, doctor = 'Dr Wilson') {
  await button(page, doctor, 'Working hours').click()
  await expect(item(page, doctor).getByLabel('Start').first()).toBeVisible()
}

test.beforeEach(async ({ signedIn: page }) => {
  await page.goto('/doctors')
})

test('adds a doctor and goes straight to hours', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: 'New doctor' }).click()
  await newForm(page).getByLabel('Name').fill('Dr Zed')
  await newForm(page).getByLabel('Specialty').fill('ENT')
  await newForm(page).getByRole('button', { name: 'Add doctor' }).click()
  await expect(item(page, 'Dr Zed')).toContainText('No working hours.')
})

test('the new doctor form can be closed', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: 'New doctor' }).click()
  await newForm(page).getByRole('button', { name: 'Close' }).click()
  await expect(newForm(page)).toHaveCount(0)
})

for (const [name, specialty, field] of [['', 'GP', 'Name'], ['Dr Z', '', 'Specialty']]) {
  test(`an empty ${field} is not sent`, async ({ signedIn: page }) => {
    let sent = 0
    page.on('request', (r) => r.method() === 'POST' && sent++)
    await page.getByRole('button', { name: 'New doctor' }).click()
    await newForm(page).getByLabel('Name').fill(name)
    await newForm(page).getByLabel('Specialty').fill(specialty)
    await newForm(page).getByRole('button', { name: 'Add doctor' }).click()
    const valid = await newForm(page)
      .getByLabel(field)
      .evaluate((input: HTMLInputElement) => input.checkValidity())
    expect(valid).toBe(false)
    expect(sent).toBe(0)
  })
}

test('a blank name shows a message', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: 'New doctor' }).click()
  await newForm(page).getByLabel('Name').fill('   ')
  await newForm(page).getByLabel('Specialty').fill('GP')
  await newForm(page).getByRole('button', { name: 'Add doctor' }).click()
  await expect(newForm(page).getByRole('alert')).toHaveText(
    'name: Cannot be blank.',
  )
})

test('edits name, specialty and active', async ({ signedIn: page }) => {
  await button(page, 'Dr Rossi', 'Edit').click()
  await item(page, 'Dr Rossi').getByLabel('Name').fill('Dr Russo')
  await item(page, 'Dr Rossi').getByLabel('Specialty').fill('Surgery')
  await item(page, 'Dr Rossi').getByLabel('Active').uncheck()
  await button(page, 'Dr Rossi', 'Save changes').click()
  await expect(item(page, 'Dr Russo')).toContainText('Inactive')
  await expect(page.getByRole('status').first()).toContainText('Saved Dr Russo.')
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(item(page, 'Dr Russo')).toContainText('Surgery')
})

test('editing can be closed without saving', async ({ signedIn: page }) => {
  await button(page, 'Dr Rossi', 'Edit').click()
  await item(page, 'Dr Rossi').getByLabel('Name').fill('Changed')
  await button(page, 'Dr Rossi', 'Close').click()
  await expect(item(page, 'Dr Rossi')).toContainText('Orthopaedics')
})

test('a failed save shows a message and can be repeated', async ({ signedIn: page }) => {
  await button(page, 'Dr Rossi', 'Edit').click()
  await breakApi(page, /\/doctors\/\d+$/)
  await button(page, 'Dr Rossi', 'Save changes').click()
  await expect(item(page, 'Dr Rossi').getByRole('alert')).toHaveText(OFFLINE)
  await page.unrouteAll()
  await button(page, 'Dr Rossi', 'Save changes').click()
  await expect(button(page, 'Dr Rossi', 'Edit')).toBeVisible()
})

test('changes hours, and free times follow', async ({ signedIn: page }) => {
  await openHours(page)
  const wilson = item(page, 'Dr Wilson')
  for (let left = 5; left > 1; left--) await wilson.getByRole('button', { name: 'Remove' }).first().click()
  await wilson.getByLabel('Day').selectOption('Friday')
  await wilson.getByLabel('Start').fill('13:00')
  await wilson.getByLabel('End').fill('13:30')
  await button(page, 'Dr Wilson', 'Save hours').click()
  await expect(wilson.getByRole('status')).toHaveText('Hours saved.')
  await button(page, 'Dr Wilson', 'Close').click()

  await page.goto(`/?date=${FRIDAY}`)
  await page.getByRole('button', { name: 'Book appointment' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Doctor', { exact: true }).selectOption('Dr Wilson, GP')
  await expect(dialog.locator('[aria-pressed]')).toHaveText(['1:00 pm'])
})

test('all hours can be removed', async ({ signedIn: page }) => {
  await openHours(page)
  for (let n = 0; n < 5; n++) await item(page, 'Dr Wilson').getByRole('button', { name: 'Remove' }).first().click()
  await expect(item(page, 'Dr Wilson')).toContainText('No working hours.')
  await button(page, 'Dr Wilson', 'Save hours').click()
  await expect(item(page, 'Dr Wilson').getByRole('status')).toBeVisible()
})

test('overlapping hours show a message and are not saved', async ({ signedIn: page }) => {
  await openHours(page)
  await button(page, 'Dr Wilson', 'Add a block').click()
  await button(page, 'Dr Wilson', 'Save hours').click()
  await expect(item(page, 'Dr Wilson').getByRole('alert')).toHaveText(
    'Working hours on the same day must not overlap.',
  )
  await page.reload()
  await openHours(page)
  await expect(item(page, 'Dr Wilson').getByLabel('Start')).toHaveCount(5)
})

test('an end before the start shows a message', async ({ signedIn: page }) => {
  await openHours(page)
  await item(page, 'Dr Wilson').getByLabel('End').first().fill('08:00')
  await button(page, 'Dr Wilson', 'Save hours').click()
  await expect(item(page, 'Dr Wilson').getByRole('alert')).toContainText(
    'End time must be after start time.',
  )
})

for (const value of ['09:10', '']) {
  test(`a start of "${value}" is not sent`, async ({ signedIn: page }) => {
    let sent = 0
    page.on('request', (r) => r.method() === 'PUT' && sent++)
    await openHours(page)
    const start = item(page, 'Dr Wilson').getByLabel('Start').first()
    await start.fill(value)
    await button(page, 'Dr Wilson', 'Save hours').click()
    expect(await start.evaluate((input: HTMLInputElement) => input.checkValidity())).toBe(false)
    expect(sent).toBe(0)
  })
}

test('hours that fail to load cannot be saved over', async ({ signedIn: page }) => {
  await breakApi(page, '**/working-hours')
  await page.reload()
  await expect(item(page, 'Dr Wilson')).toContainText('Hours could not be loaded.')
  await button(page, 'Dr Wilson', 'Working hours').click()
  await expect(item(page, 'Dr Wilson').getByRole('alert')).toHaveText(OFFLINE)
  await expect(button(page, 'Dr Wilson', 'Save hours')).toBeDisabled()
  await expect(button(page, 'Dr Wilson', 'Add a block')).toBeDisabled()
})

test('a failed hours save keeps the changes', async ({ signedIn: page }) => {
  await openHours(page)
  const end = item(page, 'Dr Wilson').getByLabel('End').first()
  await end.fill('12:00')
  await breakApi(page, '**/working-hours', 500)
  await button(page, 'Dr Wilson', 'Save hours').click()
  await expect(item(page, 'Dr Wilson').getByRole('alert')).toContainText('Something went wrong')
  await expect(end).toHaveValue('12:00')
  await page.unrouteAll()
  await button(page, 'Dr Wilson', 'Save hours').click()
  await expect(item(page, 'Dr Wilson').getByRole('status')).toBeVisible()
})
