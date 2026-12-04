import type { Page } from '@playwright/test'
import { breakApi, EMAIL, expect, OFFLINE, PASSWORD, test } from './fixtures'

async function signIn(page: Page, email = EMAIL, password = PASSWORD) {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const invalid = (page: Page, label: string) =>
  page.getByLabel(label).evaluate((input: HTMLInputElement) => !input.checkValidity())

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
})

test('signs in with the button', async ({ page }) => {
  await signIn(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tuesday, 8 December 2026')
})

test('signs in with Enter', async ({ page }) => {
  await page.getByLabel('Email').fill(EMAIL)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/')
})

for (const [email, password, field] of [
  ['', PASSWORD, 'Email'],
  ['not-an-email', PASSWORD, 'Email'],
  [EMAIL, '', 'Password'],
]) {
  test(`does not send ${field} "${field === 'Email' ? email : password}"`, async ({ page }) => {
    let sent = 0
    page.on('request', (r) => r.url().endsWith('/auth/login') && sent++)
    await signIn(page, email, password)
    expect(await invalid(page, field)).toBe(true)
    expect(sent).toBe(0)
    await expect(page).toHaveURL('/login')
  })
}

for (const [name, email, password, message] of [
  ['wrong password', EMAIL, 'wrong', 'Wrong email or password.'],
  ['unknown email', 'nobody@clinic.test', PASSWORD, 'Wrong email or password.'],
  ['password that is too long', EMAIL, 'x'.repeat(73), 'password: Password is too long.'],
]) {
  test(`shows a message for a ${name}`, async ({ page }) => {
    await signIn(page, email, password)
    await expect(page.getByRole('alert')).toHaveText(message)
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })
}

test('a message disappears after a correct sign in', async ({ page }) => {
  await signIn(page, EMAIL, 'wrong')
  await expect(page.getByRole('alert')).toBeVisible()
  await signIn(page)
  await expect(page).toHaveURL('/')
})

test('shows a message when the server cannot be reached', async ({ page }) => {
  await breakApi(page, '**/auth/login')
  await signIn(page)
  await expect(page.getByRole('alert')).toHaveText(OFFLINE)
})

test('shows a message when the server fails', async ({ page }) => {
  await breakApi(page, '**/auth/login', 500)
  await signIn(page)
  await expect(page.getByRole('alert')).toHaveText(
    'Something went wrong (500). Please try again.',
  )
})

test('explains a slow server and blocks a second click', async ({ page }) => {
  await page.route('**/auth/login', async (route) => {
    await new Promise((done) => setTimeout(done, 6500))
    await route.continue()
  })
  await signIn(page)
  await expect(page.getByRole('button', { name: 'Signing in...' })).toBeDisabled()
  await expect(page.getByRole('status')).toContainText('may be waking up', { timeout: 6000 })
  await expect(page).toHaveURL('/', { timeout: 6000 })
})

for (const path of ['/', '/doctors', '/patients']) {
  test(`${path} needs a sign in, then opens`, async ({ page }) => {
    await page.goto(path)
    await expect(page).toHaveURL('/login')
    await signIn(page)
    await expect(page).toHaveURL(path)
  })
}

test('an unknown address goes to sign in', async ({ page }) => {
  await page.goto('/nowhere')
  await expect(page).toHaveURL('/login')
})

test('five wrong passwords lock sign in for a while', async ({ page }) => {
  for (let n = 0; n < 5; n++) {
    await signIn(page, EMAIL, 'wrong')
    await expect(page.getByRole('alert')).toHaveText('Wrong email or password.')
  }
  await signIn(page)
  await expect(page.getByRole('alert')).toHaveText(
    'Too many failed sign-in attempts. Try again in 15 minutes.',
  )
})
