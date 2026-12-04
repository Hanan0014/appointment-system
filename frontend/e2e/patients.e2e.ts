import type { Page } from '@playwright/test'
import { API, breakApi, expect, OFFLINE, test } from './fixtures'

const form = (page: Page) => page.getByRole('region', { name: 'New patient' })
const search = (page: Page) => page.getByLabel('Search by name or phone')

async function fill(page: Page, values: Partial<Record<string, string>> = {}) {
  await page.getByRole('button', { name: 'New patient' }).click()
  const all = {
    'Full name': 'Yara Test', Phone: '0491 571 804', 'Date of birth': '1999-09-09', ...values,
  }
  for (const [label, value] of Object.entries(all)) await form(page).getByLabel(label).fill(value!)
}

const add = (page: Page) => form(page).getByRole('button', { name: 'Add patient' })

test.beforeEach(async ({ signedIn: page }) => {
  await page.goto('/patients')
  await expect(page.getByText('Nimal Silva')).toBeVisible()
})

test('adds a patient', async ({ signedIn: page }) => {
  await fill(page, { 'Email (optional)': 'yara@example.com' })
  await add(page).click()
  await expect(form(page)).toHaveCount(0)
  await expect(page.getByText('yara@example.com')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Added Yara Test. Welcome message recorded.')
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByRole('status')).toBeEmpty()
})

test('the new patient form can be closed', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: 'New patient' }).click()
  await form(page).getByRole('button', { name: 'Close' }).click()
  await expect(form(page)).toHaveCount(0)
})

for (const [label, value] of [['Full name', ''], ['Full name', '  '], ['Phone', ''], ['Date of birth', '']]) {
  test(`Add stays disabled with ${label} "${value}"`, async ({ signedIn: page }) => {
    await fill(page, { [label]: value })
    await expect(add(page)).toBeDisabled()
  })
}

for (const [name, values, message] of [
  ['a future date of birth', { 'Date of birth': '2099-01-01' }, 'Date of birth cannot be in the future'],
  ['an impossible date of birth', { 'Date of birth': '1800-01-01' }, 'date of birth: '],
  ['a bad email', { 'Email (optional)': 'not-an-email' }, 'email: Enter a valid email address.'],
] as const) {
  test(`${name} shows a message`, async ({ signedIn: page }) => {
    await fill(page, values)
    await add(page).click()
    await expect(form(page).getByRole('alert')).toContainText(message)
  })
}

test('a failed save keeps what was typed and can be repeated', async ({ signedIn: page }) => {
  await fill(page)
  await breakApi(page, /\/patients$/)
  await page.route('http://localhost:5311/**', (route) => route.continue())
  await add(page).click()
  await expect(form(page).getByRole('alert')).toHaveText(OFFLINE)
  await expect(form(page).getByLabel('Full name')).toHaveValue('Yara Test')
  await page.unrouteAll()
  await add(page).click()
  await expect(page.getByText('Yara Test')).toBeVisible()
})

test('edits every field, then clears the email', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: 'Edit Nimal Silva' }).click()
  await page.getByLabel('Full name').fill('Nimal Perera')
  await page.getByLabel('Phone', { exact: true }).fill('0491 571 804')
  await page.getByLabel('Date of birth').fill('1980-01-01')
  await page.getByLabel('Email (optional)').fill('n@example.com')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('row', { name: /Nimal Perera/ })).toContainText('1 January 1980')
  await expect(page.getByText('0491 571 804')).toBeVisible()
  await expect(page.getByText('n@example.com')).toBeVisible()
  await page.getByRole('button', { name: 'Edit Nimal Perera' }).click()
  await page.getByLabel('Email (optional)').fill('')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('n@example.com')).toHaveCount(0)
})

test('editing can be closed without saving', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: 'Edit Nimal Silva' }).click()
  await page.getByLabel('Full name').fill('Changed')
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByText('Nimal Silva')).toBeVisible()
})

test('a bad edit shows a message', async ({ signedIn: page }) => {
  await page.getByRole('button', { name: 'Edit Nimal Silva' }).click()
  await page.getByLabel('Date of birth').fill('2099-01-01')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('alert')).toContainText('Date of birth cannot be in the future')
})

test('searches by name and phone, with and without spaces', async ({ signedIn: page }) => {
  for (const text of ['nimal', '0491 570 006', '0491570006']) {
    await search(page).fill(text)
    await expect(page.getByText('Amara Jones')).toHaveCount(0)
    await expect(page.getByText('Nimal Silva')).toBeVisible()
    await search(page).fill('')
    await expect(page.getByText('Amara Jones')).toBeVisible()
  }
})

for (const text of ['zzzz', '%', '<script>alert(1)</script>']) {
  test(`searching "${text}" finds nobody`, async ({ signedIn: page }) => {
    await search(page).fill(text)
    await expect(page.getByText('No matching patients.')).toBeVisible()
  })
}

test('a failed search shows a message and can be repeated', async ({ signedIn: page }) => {
  await breakApi(page, /\/patients\?/)
  await search(page).fill('nimal')
  await expect(page.getByRole('alert')).toContainText(OFFLINE)
  await page.unrouteAll()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a name with HTML is shown as plain text', async ({ signedIn: page }) => {
  await fill(page, { 'Full name': '<img src=x onerror=alert(1)>' })
  await add(page).click()
  await expect(page.getByText('<img src=x onerror=alert(1)>')).toBeVisible()
})

test('only 20 results are shown, with a hint', async ({ signedIn: page, request, token }) => {
  for (let n = 0; n < 15; n++) {
    await request.post(`${API}/patients`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { full_name: `Pat ${n}`, phone: '1', date_of_birth: '1990-01-01' },
    })
  }
  await page.reload()
  await expect(page.getByRole('row')).toHaveCount(21) // a heading row and 20 patients
  await expect(page.getByText('Showing the first 20.')).toBeVisible()
})

test('the table shows each patient’s details in columns', async ({ signedIn: page }) => {
  const row = page.getByRole('row', { name: /Nimal Silva/ })
  await expect(row.getByRole('cell')).toHaveText(['14 March 1985', '41', '0491 570 006', 'None', 'Edit'])
  const headings = page.getByRole('columnheader')
  await expect(headings).toHaveText(['Name', 'Date of birth', 'Age', 'Phone', 'Email', 'Actions'])
})

test('the page uses the full width', async ({ signedIn: page }) => {
  const table = await page.getByRole('table').boundingBox()
  const main = await page.locator('main').boundingBox()
  expect(table!.width).toBeGreaterThan(main!.width - 40)
})

test('the table scrolls inside its box on a phone, not the whole page', async ({ signedIn: page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('table')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
