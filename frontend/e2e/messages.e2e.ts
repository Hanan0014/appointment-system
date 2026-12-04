import type { Page } from '@playwright/test'
import { call, doctorId, expect, FRIDAY, patientId, test, TUESDAY } from './fixtures'

const outbox = (page: Page) => page.getByRole('list', { name: 'Messages' })
/** The message to this person for this event. Other messages may mention the name in their text. */
const message = (page: Page, name: string, event: string) =>
  outbox(page)
    .getByRole('listitem')
    .filter({ has: page.getByText(name, { exact: true }) })
    .filter({ has: page.getByText(event, { exact: true }) })

async function bookFriday(page: Page) {
  await page.goto(`/?date=${FRIDAY}`)
  await page.getByRole('button', { name: 'Book appointment' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Doctor', { exact: true }).selectOption('Dr Wilson, GP')
  await dialog.getByLabel('Search patients').fill('Isla')
  await dialog.getByRole('button', { name: /Isla Brown/ }).click()
  await dialog.getByLabel('Description').fill('Sore throat')
  await dialog.getByRole('button', { name: '4:30 pm', exact: true }).click()
  await dialog.getByRole('button', { name: 'Book', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Messages recorded for the patient and doctor.')
}

test('booking messages the patient by SMS and the doctor by email', async ({ signedIn: page }) => {
  await bookFriday(page)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Messages' }).click()
  await expect(page.getByText('Demo mode:')).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss' }).click() // the booking confirmation
  const patient = message(page, 'Isla Brown', 'Booked')
  await expect(patient).toContainText('SMS to 0491 571 491. Demo: not sent.')
  await expect(patient).toContainText(
    'Hi Isla, your appointment with Dr Wilson (GP) is booked for Friday 11 December 2026 at 4:30 pm',
  )
  await expect(patient).toContainText('After a change by Reception')
  const doctor = message(page, 'Dr Wilson', 'Booked')
  await expect(doctor).toContainText('Email to wilson@clinic.test. Demo: not sent.')
  await expect(doctor).toContainText('Description: Sore throat.')
})

test('a doctor without email gets an SMS', async ({ signedIn: page, request, token }) => {
  await call(request, token, 'POST', '/appointments', {
    doctor_id: await doctorId(request, token, 'Dr Rossi'),
    patient_id: await patientId(request, token, 'Hiro'),
    start_at: `${FRIDAY}T10:00:00+11:00`, duration_min: 30, reason: 'Knee',
  })
  await page.goto('/messages')
  await expect(message(page, 'Dr Rossi', 'Booked')).toContainText('SMS to 0491 573 087')
})

test('rescheduling and cancelling message both, from the appointment', async ({ signedIn: page }) => {
  await page.goto(`/?date=${TUESDAY}`)
  const card = page.getByRole('button', { name: /Amara Jones with Dr Wilson, Booked$/ })
  await card.click()
  const details = page.getByRole('dialog', { name: 'Appointment details' })
  await details.getByRole('button', { name: 'Reschedule' }).click()
  const move = page.getByRole('dialog', { name: 'Reschedule appointment' })
  await move.getByLabel('Date', { exact: true }).fill(FRIDAY)
  await move.getByRole('button', { name: '4:15 pm', exact: true }).click()
  await move.getByRole('button', { name: 'Save new time' }).click()
  await expect(page.getByRole('status')).toContainText('Messages recorded')

  await page.getByRole('button', { name: /Amara Jones with Dr Wilson, Booked$/ }).click()
  await details.getByRole('button', { name: 'Cancel appointment' }).click()
  await details.getByRole('button', { name: 'Yes, cancel it' }).click()
  await expect(page.getByRole('status')).toContainText(
    'Cancelled: Amara Jones with Dr Wilson. Messages recorded for the patient and doctor.',
  )

  await page.getByRole('button', { name: /Amara Jones with Dr Wilson, Cancelled$/ }).click()
  await details.getByRole('link', { name: 'Messages about this appointment' }).click()
  await expect(page).toHaveURL(/\/messages\?appointment=\d+$/)
  await expect(page.getByText('Showing one appointment.')).toBeVisible()
  await expect(outbox(page).getByRole('listitem')).toHaveCount(4)
  await expect(message(page, 'Amara Jones', 'Rescheduled')).toContainText(
    'to Friday 11 December 2026 at 4:15 pm',
  )
  await expect(message(page, 'Dr Wilson', 'Cancelled')).toContainText('Appointment cancelled: Amara Jones')
  await page.getByRole('link', { name: 'Show all messages' }).click()
  await expect(page).toHaveURL('/messages')
})

test('filters show patients or doctors only', async ({ signedIn: page }) => {
  await bookFriday(page)
  await page.goto('/messages')
  const group = page.getByRole('group', { name: 'Show messages to' })
  await group.getByRole('button', { name: 'Patients' }).click()
  await expect(group.getByRole('button', { name: 'Patients' })).toHaveAttribute('aria-pressed', 'true')
  await expect(outbox(page).getByText('Doctor', { exact: true })).toHaveCount(0)
  await expect(outbox(page).getByText('Patient', { exact: true })).toHaveCount(1)
  await group.getByRole('button', { name: 'Doctors' }).click()
  await expect(outbox(page).getByText('Patient', { exact: true })).toHaveCount(0)
  await group.getByRole('button', { name: 'Everyone' }).click()
  await expect(outbox(page).getByRole('listitem')).toHaveCount(2)
})

test('new patients and doctors are welcomed', async ({ signedIn: page }) => {
  await page.goto('/patients')
  await page.getByRole('button', { name: 'New patient' }).click()
  const form = page.getByRole('region', { name: 'New patient' })
  await form.getByLabel('Full name').fill('Yara Test')
  await form.getByLabel('Phone').fill('0491 571 804')
  await form.getByLabel('Date of birth').fill('1999-09-09')
  await form.getByRole('button', { name: 'Add patient' }).click()
  await expect(page.getByRole('status')).toContainText('Welcome message recorded.')

  await page.goto('/doctors')
  await page.getByRole('button', { name: 'New doctor' }).click()
  const doctorForm = page.getByRole('region', { name: 'New doctor' })
  await doctorForm.getByLabel('Name').fill('Dr Zed')
  await doctorForm.getByLabel('Specialty').fill('ENT')
  await doctorForm.getByLabel('Email (optional)').fill('zed@clinic.test')
  await doctorForm.getByLabel('Phone (optional)').fill('0491 574 118')
  await doctorForm.getByRole('button', { name: 'Add doctor' }).click()
  await expect(page.getByRole('status')).toContainText('Welcome message recorded.')

  await page.goto('/messages')
  await expect(message(page, 'Yara Test', 'Welcome')).toContainText('Welcome to the clinic, Yara.')
  await expect(message(page, 'Dr Zed', 'Welcome')).toContainText('Email to zed@clinic.test')
  await expect(message(page, 'Dr Zed', 'Welcome')).toContainText('Reception will set up your working hours.')
})

test('a doctor with no contact details is flagged, not silently skipped', async ({ signedIn: page }) => {
  await page.goto('/doctors')
  await page.getByRole('button', { name: 'New doctor' }).click()
  const form = page.getByRole('region', { name: 'New doctor' })
  await form.getByLabel('Name').fill('Dr Quiet')
  await form.getByLabel('Specialty').fill('GP')
  await form.getByRole('button', { name: 'Add doctor' }).click()
  await page.goto('/doctors')
  await expect(page.getByRole('listitem', { name: 'Dr Quiet' })).toContainText(
    'No contact details, so messages cannot reach this doctor',
  )
  await page.goto('/messages')
  await expect(message(page, 'Dr Quiet', 'Welcome')).toContainText(
    'Not sent: this doctor has no email or phone. Add one on the Doctors page.',
  )
})

test('contact details can be changed and cleared', async ({ signedIn: page }) => {
  await page.goto('/doctors')
  const item = page.getByRole('listitem', { name: 'Dr Chen' })
  await expect(item).toContainText('chen@clinic.test')
  await item.getByRole('button', { name: 'Edit' }).click()
  await item.getByLabel('Email (optional)').fill('')
  await item.getByLabel('Phone (optional)').fill('')
  await item.getByRole('button', { name: 'Save changes' }).click()
  await expect(item).toContainText('No contact details')
  await item.getByRole('button', { name: 'Edit' }).click()
  await item.getByLabel('Email (optional)').fill('a@b') // the browser allows this, the server does not
  await item.getByRole('button', { name: 'Save changes' }).click()
  await expect(item.getByRole('alert')).toHaveText('email: Enter a valid email address.')
})

test('refresh shows messages made elsewhere', async ({ signedIn: page, request, token }) => {
  await page.goto('/messages')
  await expect(page.getByText('No messages yet.')).toBeVisible()
  await call(request, token, 'POST', '/patients', {
    full_name: 'Late Arrival', phone: '0491 574 632', date_of_birth: '1980-01-01',
  })
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(message(page, 'Late Arrival', 'Welcome')).toBeVisible()
})
