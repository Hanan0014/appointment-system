import type { Page } from '@playwright/test'
import {
  breakApi, call, doctorId, expect, FRIDAY, MONDAY, OFFLINE, patientId, SATURDAY, test, TUESDAY,
} from './fixtures'

const dialog = (page: Page) => page.getByRole('dialog')
const slot = (page: Page, doctor: string, label: string) =>
  page.getByRole('region', { name: doctor, exact: true }).getByRole('button', { name: label })
const time = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true })
const bookButton = (page: Page) => dialog(page).getByRole('button', { name: 'Book', exact: true })

async function open(page: Page, date = FRIDAY) {
  await page.goto(`/?date=${date}`)
  await page.getByRole('button', { name: 'Book appointment' }).click()
}

async function pickPatient(page: Page, name: string) {
  await dialog(page).getByLabel('Search patients').fill(name)
  await dialog(page).getByRole('button', { name: new RegExp(name) }).click()
}

async function fill(page: Page, patient = 'Isla Brown') {
  await dialog(page).getByLabel('Doctor', { exact: true }).selectOption('Dr Wilson, GP')
  await pickPatient(page, patient)
  await dialog(page).getByLabel('Reason').fill('Cough')
  await time(page, '4:30 pm').click()
}

test('books an appointment', async ({ signedIn: page }) => {
  await open(page)
  await fill(page)
  await bookButton(page).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(slot(page, 'Dr Wilson', '4:30 pm Isla Brown, Booked')).toBeVisible()
  await expect(page.getByRole('status')).toContainText(
    'Booked: Isla Brown with Dr Wilson, Friday, 11 December 2026 at 4:30 pm.',
  )
})

test('a double click books once', async ({ signedIn: page }) => {
  await open(page)
  await fill(page)
  await bookButton(page).dblclick()
  await expect(dialog(page)).toHaveCount(0)
  await expect(slot(page, 'Dr Wilson', '4:30 pm Isla Brown, Booked')).toHaveCount(1)
})

test('Book stays disabled until everything is filled in', async ({ signedIn: page }) => {
  await open(page)
  await expect(bookButton(page)).toBeDisabled()
  await dialog(page).getByLabel('Doctor', { exact: true }).selectOption('Dr Wilson, GP')
  await expect(bookButton(page)).toBeDisabled()
  await time(page, '4:30 pm').click()
  await expect(bookButton(page)).toBeDisabled()
  await pickPatient(page, 'Isla Brown')
  await expect(bookButton(page)).toBeDisabled()
  await dialog(page).getByLabel('Reason').fill('   ')
  await expect(bookButton(page)).toBeDisabled()
  await dialog(page).getByLabel('Reason').fill('Cough')
  await expect(bookButton(page)).toBeEnabled()
})

test('changing doctor, date or duration clears the chosen time', async ({ signedIn: page }) => {
  await open(page)
  await fill(page)
  await dialog(page).getByLabel('Duration').selectOption('60 minutes')
  await expect(bookButton(page)).toBeDisabled() // 4:30 + 60 min is past closing
  await expect(time(page, '4:00 pm')).toBeVisible()
  await expect(time(page, '4:30 pm')).toHaveCount(0)
  await dialog(page).getByLabel('Date', { exact: true }).fill(SATURDAY)
  await expect(dialog(page)).toContainText('No free times.')
  await expect(dialog(page)).toContainText('Saturday, 12 December 2026')
})

test('a past date gives no times', async ({ signedIn: page }) => {
  await open(page, MONDAY)
  await expect(dialog(page).getByLabel('Date', { exact: true })).toHaveValue(TUESDAY)
  await dialog(page).getByLabel('Doctor', { exact: true }).selectOption('Dr Wilson, GP')
  await dialog(page).getByLabel('Date', { exact: true }).fill(MONDAY)
  await expect(dialog(page)).toContainText('No free times.')
})

test('times earlier today are not offered', async ({ signedIn: page }) => {
  await open(page, TUESDAY)
  await dialog(page).getByLabel('Doctor', { exact: true }).selectOption('Dr Wilson, GP')
  await expect(time(page, '10:00 am')).toBeVisible()
  await expect(time(page, '9:45 am')).toHaveCount(0)
})

test('a cleared date asks for one', async ({ signedIn: page }) => {
  await open(page)
  await dialog(page).getByLabel('Doctor', { exact: true }).selectOption('Dr Wilson, GP')
  await dialog(page).getByLabel('Date', { exact: true }).fill('')
  await expect(dialog(page)).toContainText('Choose a doctor and date to see free times.')
})

test('a slot taken by a colleague is explained and removed', async ({
  signedIn: page, request, token,
}) => {
  await open(page)
  await fill(page)
  await call(request, token, 'POST', '/appointments', {
    doctor_id: await doctorId(request, token, 'Dr Wilson'),
    patient_id: await patientId(request, token, 'Hiro'),
    start_at: `${FRIDAY}T16:30:00+11:00`, duration_min: 30, reason: 'x',
  })
  await bookButton(page).click()
  await expect(dialog(page).getByRole('alert')).toHaveText(
    'The doctor already has an appointment at this time.',
  )
  await expect(time(page, '4:30 pm')).toHaveCount(0)
  await expect(dialog(page)).toContainText('Isla Brown') // nothing else is lost
})

test('a patient who is busy with another doctor is explained', async ({
  signedIn: page, request, token,
}) => {
  await call(request, token, 'POST', '/appointments', {
    doctor_id: await doctorId(request, token, 'Dr Perera'),
    patient_id: await patientId(request, token, 'Isla'),
    start_at: `${FRIDAY}T16:30:00+11:00`, duration_min: 30, reason: 'x',
  })
  await open(page)
  await fill(page)
  await bookButton(page).click()
  await expect(dialog(page).getByRole('alert')).toHaveText(
    'The patient already has an appointment at this time.',
  )
})

test('a doctor made inactive meanwhile is explained', async ({
  signedIn: page, request, token,
}) => {
  await open(page)
  await fill(page)
  const id = await doctorId(request, token, 'Dr Wilson')
  await call(request, token, 'PATCH', `/doctors/${id}`, { active: false })
  await bookButton(page).click()
  await expect(dialog(page).getByRole('alert')).toHaveText('This doctor is not active.')
})

for (const [name, url, where] of [
  ['booking', /\/appointments$/, 'save'],
  ['free times', /\/availability/, 'times'],
  ['patient search', /\/patients\?/, 'search'],
] as const) {
  test(`shows a message when ${name} cannot reach the server`, async ({ signedIn: page }) => {
    await open(page)
    if (where === 'save') await fill(page)
    await breakApi(page, url)
    if (where === 'save') await bookButton(page).click()
    if (where === 'times') await dialog(page).getByLabel('Doctor', { exact: true }).selectOption('Dr Wilson, GP')
    if (where === 'search') await dialog(page).getByLabel('Search patients').fill('x')
    await expect(dialog(page).getByText(OFFLINE)).toBeVisible()
  })
}

test('can be tried again after a failed booking', async ({ signedIn: page }) => {
  await open(page)
  await fill(page)
  await breakApi(page, /\/appointments$/, 500)
  await bookButton(page).click()
  await expect(dialog(page).getByRole('alert')).toContainText('Something went wrong (500)')
  await page.unrouteAll()
  await bookButton(page).click()
  await expect(dialog(page)).toHaveCount(0)
})

test('closes with the button and with Escape, booking nothing', async ({ signedIn: page }) => {
  await open(page)
  await fill(page)
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Book appointment' }).click()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Book appointment' }).click()
  await dialog(page).getByRole('button', { name: 'Close dialog' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(slot(page, 'Dr Wilson', /^4:30 pm/)).toHaveCount(0)
})

test('patient can be changed, and a search can find nobody', async ({ signedIn: page }) => {
  await open(page)
  await pickPatient(page, 'Isla Brown')
  await dialog(page).getByRole('button', { name: 'Change' }).click()
  await dialog(page).getByLabel('Search patients').fill('zzzz')
  await expect(dialog(page)).toContainText('No matching patients.')
  await pickPatient(page, 'Grace Murphy')
  await expect(dialog(page)).toContainText('Grace Murphy')
})

test('a new patient can be added while booking', async ({ signedIn: page }) => {
  await open(page)
  await dialog(page).getByRole('button', { name: 'Add a new patient' }).click()
  await dialog(page).getByRole('button', { name: 'Back to search' }).click()
  await dialog(page).getByRole('button', { name: 'Add a new patient' }).click()
  const add = dialog(page).getByRole('button', { name: 'Add patient' })
  await expect(add).toBeDisabled()
  await dialog(page).getByLabel('Full name').fill('Zed New')
  await dialog(page).getByLabel('Phone').fill('0491 571 804')
  await expect(add).toBeDisabled()
  await dialog(page).getByLabel('Date of birth').fill('2027-01-01')
  await dialog(page).getByLabel('Email (optional)').fill('zed@example.com')
  await add.click()
  await expect(dialog(page).getByRole('alert')).toContainText(
    'Date of birth cannot be in the future',
  )
  await dialog(page).getByLabel('Date of birth').fill('1990-05-05')
  await add.click()
  await expect(dialog(page)).toContainText('Zed New')
  await expect(dialog(page).getByRole('button', { name: 'Change' })).toBeVisible()
})

async function reschedule(page: Page) {
  await page.goto(`/?date=${TUESDAY}`)
  await slot(page, 'Dr Wilson', /Amara Jones, Booked$/).click()
  await dialog(page).getByRole('button', { name: 'Reschedule' }).click()
  await expect(dialog(page)).toHaveAccessibleName('Reschedule appointment')
}

test('reschedules an appointment', async ({ signedIn: page }) => {
  await reschedule(page)
  await expect(dialog(page)).toContainText('Amara Jones with Dr Wilson')
  await dialog(page).getByLabel('Date', { exact: true }).fill(FRIDAY)
  await dialog(page).getByLabel('Duration').selectOption('45 minutes')
  await time(page, '4:15 pm').click()
  await dialog(page).getByRole('button', { name: 'Save new time' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Friday, 11 December 2026')
  await expect(slot(page, 'Dr Wilson', '4:15 pm Amara Jones, Booked')).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Moved: Amara Jones with Dr Wilson')
})

test('rescheduling something a colleague cancelled explains why', async ({
  signedIn: page, request, token,
}) => {
  await reschedule(page)
  await expect(dialog(page).locator('[aria-pressed=true]')).toBeVisible()
  const list = await call(request, token, 'GET', `/appointments?date=${TUESDAY}`)
  const id = list.find((a: { doctor_name: string }) => a.doctor_name === 'Dr Wilson').id
  await call(request, token, 'POST', `/appointments/${id}/cancel`)
  await dialog(page).getByRole('button', { name: 'Save new time' }).click()
  await expect(dialog(page).getByRole('alert')).toHaveText(
    'This appointment is already cancelled.',
  )
})
