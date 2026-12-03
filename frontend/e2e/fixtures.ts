import { appendFileSync } from 'node:fs'
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test'
import { recordControls } from './recorder'

export { expect }

// An address, not a name: looking up "localhost" sometimes took 10 seconds.
export const API = 'http://127.0.0.1:8771'
export const EMAIL = 'reception@clinic.test'
export const PASSWORD = 'demo1234'
const CONTROLS_FILE = `${import.meta.dirname}/../node_modules/.e2e/controls.jsonl`

// The same moment as the test backend: Tuesday 8 December 2026, 10:00 am in Melbourne.
const NOW = new Date('2026-12-07T23:00:00Z')
export const MONDAY = '2026-12-07' // yesterday
export const TUESDAY = '2026-12-08' // today
export const WEDNESDAY = '2026-12-09'
export const FRIDAY = '2026-12-11'
export const SATURDAY = '2026-12-12'

type Fixtures = {
  token: string
  signedIn: Page
}

export const test = base.extend<Fixtures>({
  page: async ({ page, request }, use) => {
    expect((await request.post(`${API}/e2e/reset`)).ok()).toBe(true)
    await page.clock.setFixedTime(NOW)
    await page.addInitScript(recordControls)

    const crashes: string[] = []
    page.on('pageerror', (error) => crashes.push(error.message))

    // A page load forgets the record, so save it just before each one.
    const save = async () => {
      const found = await page
        .evaluate(() => (window as unknown as { __controls?: () => unknown }).__controls?.())
        .catch(() => undefined)
      if (found) appendFileSync(CONTROLS_FILE, `${JSON.stringify(found)}\n`)
    }
    const { goto, reload } = page
    page.goto = async (...args) => (await save(), goto.apply(page, args))
    page.reload = async (...args) => (await save(), reload.apply(page, args))

    await use(page)
    await save()
    expect(crashes, 'the page crashed').toEqual([])
  },

  token: async ({ request, page }, use) => {
    void page // the page fixture resets the database first
    const reply = await request.post(`${API}/auth/login`, {
      data: { email: EMAIL, password: PASSWORD },
    })
    await use((await reply.json()).access_token)
  },

  signedIn: async ({ page, token }, use) => {
    await page.addInitScript((value) => {
      if (sessionStorage.getItem('started')) return // keep a later sign-out
      sessionStorage.setItem('started', '1')
      localStorage.setItem('session', JSON.stringify({ token: value, name: 'Reception' }))
    }, token)
    await use(page)
  },
})

/** Call the backend directly, as another receptionist would. */
export async function call(
  request: APIRequestContext,
  token: string,
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  data?: unknown,
) {
  const reply = await request.fetch(API + path, {
    method, data, headers: { Authorization: `Bearer ${token}` },
  })
  return reply.json()
}

export async function doctorId(request: APIRequestContext, token: string, name: string) {
  const doctors = await call(request, token, 'GET', '/doctors')
  return doctors.find((d: { name: string }) => d.name === name).id as number
}

export async function patientId(request: APIRequestContext, token: string, name: string) {
  const found = await call(request, token, 'GET', `/patients?q=${encodeURIComponent(name)}`)
  return found[0].id as number
}

/** Make the server answer one kind of request with an error. */
export async function breakApi(page: Page, url: string | RegExp, status?: number) {
  await page.route(url, (route) =>
    status
      ? route.fulfill({ status, body: '<h1>error</h1>', headers: { 'access-control-allow-origin': '*' } })
      : route.abort(),
  )
}

export const OFFLINE = 'Cannot reach the server. Check your connection and try again.'
