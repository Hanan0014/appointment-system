import type { Page } from '@playwright/test'
import { breakApi, expect, FRIDAY, OFFLINE, test } from './fixtures'

const box = (page: Page) => page.getByRole('region', { name: 'Booking assistant' })
const input = (page: Page) => box(page).getByLabel('Describe the booking')
const find = (page: Page) => box(page).getByRole('button', { name: 'Find times' })
const dialog = (page: Page) => page.getByRole('dialog')

async function ask(page: Page, text: string) {
  await input(page).fill(text)
  await find(page).click()
}

test.beforeEach(async ({ signedIn: page }) => {
  await page.goto('/')
})

test('a suggested time can be checked and booked', async ({ signedIn: page }) => {
  await ask(page, 'normal request')
  for (const fact of [
    'Cardiology', 'Friday, 11 December 2026', 'morning', '30 minutes', 'Grace', 'Check up',
  ]) {
    await expect(box(page)).toContainText(fact)
  }
  await box(page).getByRole('button', { name: /^9:15 am, Dr Perera/ }).click()
  await expect(dialog(page).getByLabel('Date', { exact: true })).toHaveValue(FRIDAY)
  await expect(dialog(page).getByLabel('Reason')).toHaveValue('Check up')
  await expect(dialog(page).getByRole('button', { name: '9:15 am', exact: true })).toHaveAttribute(
    'aria-pressed', 'true',
  )
  const book = dialog(page).getByRole('button', { name: 'Book', exact: true })
  await expect(book).toBeDisabled() // the AI never chooses the patient
  await dialog(page).getByRole('button', { name: /Grace Murphy/ }).click()
  await book.click()
  await expect(
    page.getByRole('region', { name: 'Dr Perera', exact: true }).getByRole('button', { name: '9:15 am Grace Murphy, Booked' }),
  ).toBeVisible()
  await expect(input(page)).toHaveValue('')
})

test('Enter sends the request', async ({ signedIn: page }) => {
  await input(page).fill('normal request')
  await page.keyboard.press('Enter')
  await expect(box(page)).toContainText('Found')
})

test('an empty or blank request cannot be sent', async ({ signedIn: page }) => {
  await expect(find(page)).toBeDisabled()
  await input(page).fill('   ')
  await expect(find(page)).toBeDisabled()
})

test('a request is limited to 500 characters', async ({ signedIn: page }) => {
  await input(page).pressSequentially('x'.repeat(5))
  await expect(input(page)).toHaveAttribute('maxlength', '500')
})

for (const [text, message] of [
  ['no doctor', 'Please add: doctor.'],
  ['no date', 'Please add: date.'],
  ['no duration', 'Please add: duration.'],
  ['weekend', 'No free times match. Try another date, time or doctor.'],
  ['junk', 'Sorry, I could not understand that. Please rephrase it.'],
  ['fail', 'The assistant is unavailable. Please book manually.'],
]) {
  test(`"${text}" explains itself and offers the form`, async ({ signedIn: page }) => {
    await ask(page, text)
    await expect(box(page)).toContainText(message)
    await box(page).getByRole('button', { name: 'Continue in the booking form' }).click()
    await expect(dialog(page)).toBeVisible()
    if (text === 'no duration') {
      await expect(dialog(page).getByLabel('Search patients')).toHaveValue('Grace')
      await expect(dialog(page).getByLabel('Date', { exact: true })).toHaveValue(FRIDAY)
    }
  })
}

test('typing again removes the old answer', async ({ signedIn: page }) => {
  await ask(page, 'normal request')
  await expect(box(page)).toContainText('Found')
  await input(page).fill('something else')
  await expect(box(page)).not.toContainText('Found')
})

test('typing again removes the old error', async ({ signedIn: page }) => {
  await breakApi(page, '**/assistant/parse')
  await ask(page, 'normal request')
  await expect(box(page).getByRole('alert')).toHaveText(OFFLINE)
  await input(page).fill('something else')
  await expect(box(page).getByRole('alert')).toHaveCount(0)
})

test('a server failure shows a message and can be repeated', async ({ signedIn: page }) => {
  await breakApi(page, '**/assistant/parse', 500)
  await ask(page, 'normal request')
  await expect(box(page).getByRole('alert')).toContainText('Something went wrong (500)')
  await page.unrouteAll()
  await find(page).click()
  await expect(box(page)).toContainText('Found')
})

test('is locked while waiting', async ({ signedIn: page }) => {
  await page.route('**/assistant/parse', async (route) => {
    await new Promise((done) => setTimeout(done, 800))
    await route.continue()
  })
  await ask(page, 'normal request')
  await expect(box(page).getByRole('button', { name: 'Looking...' })).toBeDisabled()
  await expect(input(page)).toBeDisabled()
  await expect(box(page)).toContainText('Found')
})

for (const name of ['switched off', 'unreachable']) {
  test(`is hidden when ${name}, and booking still works`, async ({ signedIn: page }) => {
    await page.route('**/assistant/status', (route) =>
      name === 'unreachable'
        ? route.abort()
        : route.fulfill({ json: { enabled: false }, headers: { 'access-control-allow-origin': '*' } }),
    )
    await page.reload()
    await expect(page.getByRole('region', { name: 'Dr Wilson' })).toBeVisible()
    await expect(box(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Book appointment' }).click()
    await expect(dialog(page)).toBeVisible()
  })
}

test('ten requests a minute, then a polite wait', async ({ signedIn: page }) => {
  for (let n = 0; n < 10; n++) {
    await ask(page, `normal request ${n}`)
    await expect(box(page)).toContainText('Found')
  }
  await ask(page, 'one more')
  await expect(box(page).getByRole('alert')).toContainText('Please wait')
})
