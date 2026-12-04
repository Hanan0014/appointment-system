import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

const box = (page: Page) => page.getByRole('region', { name: 'Booking assistant' })
const input = (page: Page) => box(page).getByLabel('Describe the booking')

async function record(page: Page) {
  await box(page).getByRole('button', { name: 'Speak' }).click()
  const stop = box(page).getByRole('button', { name: /^Stop \(\d+s\)$/ })
  await expect(stop).toBeVisible()
  await page.waitForTimeout(600) // a moment of the fake microphone's tone
  await stop.click()
}

test('speaking fills in the request to check, without searching', async ({ signedIn: page }) => {
  let searched = 0
  page.on('request', (r) => r.url().endsWith('/assistant/parse') && searched++)
  await page.goto('/')
  await input(page).fill('old text')
  await record(page)
  await expect(input(page)).toHaveValue('Dr Wilson on Friday, 30 minutes')
  expect(searched).toBe(0)
  await box(page).getByRole('button', { name: 'Find times' }).click()
  await expect(box(page)).toContainText('Found')
})

test('shows that it is writing the words down', async ({ signedIn: page }) => {
  await page.route('**/assistant/transcribe', async (route) => {
    await new Promise((done) => setTimeout(done, 800))
    await route.continue()
  })
  await page.goto('/')
  await record(page)
  await expect(box(page).getByRole('button', { name: 'Writing it down...' })).toBeDisabled()
  await expect(input(page)).toHaveValue('Dr Wilson on Friday, 30 minutes')
})

for (const [name, reply, message] of [
  ['nothing heard', { status: 200, json: { text: '' } }, 'Nothing was heard. Please try again, or type the request.'],
  ['voice service down', { status: 503, json: { detail: 'Voice input is unavailable. Please type the request.' } }, 'Voice input is unavailable. Please type the request.'],
  ['limit reached', { status: 429, json: { detail: 'Please wait 30 seconds before asking the assistant again.' } }, 'Please wait 30 seconds before asking the assistant again.'],
] as const) {
  test(`${name} is explained`, async ({ signedIn: page }) => {
    await page.route('**/assistant/transcribe', (route) =>
      route.fulfill({ ...reply, headers: { 'access-control-allow-origin': '*' } }),
    )
    await page.goto('/')
    await record(page)
    await expect(box(page).getByRole('alert')).toHaveText(message)
    await expect(box(page).getByRole('button', { name: 'Speak' })).toBeEnabled()
  })
}

test('a blocked microphone is explained', async ({ signedIn: page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Denied', 'NotAllowedError'))
  })
  await page.goto('/')
  await box(page).getByRole('button', { name: 'Speak' }).click()
  await expect(box(page).getByRole('alert')).toHaveText(
    'Microphone access is blocked. Allow it in the browser, or type the request.',
  )
})

test('no Speak button when voice is off or the browser cannot record', async ({ signedIn: page }) => {
  await page.route('**/assistant/status', (route) =>
    route.fulfill({ json: { enabled: true, voice: false }, headers: { 'access-control-allow-origin': '*' } }),
  )
  await page.goto('/')
  await expect(input(page)).toBeVisible()
  await expect(box(page).getByRole('button', { name: 'Speak' })).toHaveCount(0)
  await page.unrouteAll()
  await page.addInitScript(() => Object.defineProperty(window, 'MediaRecorder', { value: undefined }))
  await page.reload()
  await expect(input(page)).toBeVisible()
  await expect(box(page).getByRole('button', { name: 'Speak' })).toHaveCount(0)
})
