import type { Page } from '@playwright/test'
import { breakApi, expect, OFFLINE, test } from './fixtures'

const item = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true })
const newForm = (page: Page) => page.getByRole('region', { name: 'New doctor' })
const button = (page: Page, doctor: string, name: string) =>
  item(page, doctor).getByRole('button', { name, exact: true })

test.beforeEach(async ({ signedIn: page }) => {
  await page.goto('/doctors')
})

test('adds a doctor and goes straight to hours', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: 'New doctor' }).click()
  await newForm(page).getByLabel('Name').fill('Dr Zed')
  await newForm(page).getByLabel('Specialty').fill('ENT')
  await newForm(page).getByRole('button', { name: 'Add doctor' }).click()
  await expect(page).toHaveURL(/\/doctors\/\d+#hours-title$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dr Zed')
  await expect(page.getByText('Not working', { exact: true })).toHaveCount(14) // grid and editor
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

test('each doctor shows a summary of their hours', async ({ signedIn: page }) => {
  await expect(item(page, 'Dr Perera')).toContainText('Mon to Fri: 9:00 am to 12:00 pm, 1:00 pm to 5:00 pm')
})

test('hours that fail to load do not hide the doctors', async ({ signedIn: page }) => {
  await breakApi(page, '**/working-hours')
  await page.reload()
  await expect(item(page, 'Dr Wilson')).toContainText('Hours could not be loaded.')
})
