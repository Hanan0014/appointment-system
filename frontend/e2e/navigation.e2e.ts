import { breakApi, expect, OFFLINE, test } from './fixtures'

for (const start of ['/', '/doctors', '/patients', '/doctors/2', '/messages']) {
  test(`every header link works from ${start}`, async ({ signedIn: page }) => {
    for (const [link, path, title] of [
      ['Doctors', '/doctors', 'Doctors'],
      ['Patients', '/patients', 'Patients'],
      ['Appointments', '/', 'Tuesday, 8 December 2026'],
      ['Messages', '/messages', 'Messages'],
    ]) {
      await page.goto(start)
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: link }).click()
      await expect(page).toHaveURL(path)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
      await expect(
        page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: link }),
      ).toHaveAttribute('aria-current', 'page')
    }
  })

  test(`the skip link on ${start} jumps past the header`, async ({ signedIn: page }) => {
    await page.goto(start)
    await page.waitForLoadState('networkidle') // a person tabs once the page has loaded
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Skip to main content' })
    await expect(skip).toBeFocused()
    await skip.click()
    await expect(page).toHaveURL(new RegExp(`${start}#main$`))
  })

  test(`sign out works from ${start}`, async ({ signedIn: page }) => {
    await page.goto(start)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL('/login')
    await page.goto(start)
    await expect(page).toHaveURL('/login')
  })

  test(`an expired sign in on ${start} goes to the login page`, async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem('session', JSON.stringify({ token: 'expired', name: 'Reception' })),
    )
    await page.goto(start)
    await expect(page).toHaveURL('/login')
  })

  test(`a failed load on ${start} can be tried again`, async ({ signedIn: page }) => {
    await breakApi(page, /\/(doctors|patients|appointments|messages)(\?|$)/)
    // The app's own pages share these paths, so let them through.
    await page.route('http://localhost:5311/**', (route) => route.continue())
    await page.goto(start)
    await expect(page.getByRole('alert')).toContainText(OFFLINE)
    await page.unrouteAll()
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)
    const text =
      { '/patients': 'Amara Jones', '/doctors/2': 'Weekly working hours', '/messages': 'No messages yet.' }[start] ??
      'Dr Chen'
    await expect(page.getByText(text).and(page.locator(':not(option)')).first()).toBeVisible()
  })
}
