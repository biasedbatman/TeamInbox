import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const { TEAMINBOX_BROWSER_URL: baseUrl = 'http://127.0.0.1:3193',
  TEAMINBOX_PLAYWRIGHT_MODULE: modulePath, TEAMINBOX_BROWSER_EXECUTABLE: executablePath } = process.env
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : 'playwright')
const browser = await chromium.launch({ executablePath })
try {
  const desktop = await browser.newPage()
  const home = await desktop.goto(baseUrl)
  assert.equal(home?.status(), 200)
  await desktop.getByRole('heading', { name: 'One inbox for your whole team' }).waitFor()
  await desktop.getByRole('link', { name: 'தமிழ்' }).click()
  await desktop.getByRole('heading', { name: 'உங்கள் குழுவிற்கு ஒரே செய்திப்பெட்டி' }).waitFor()
  for (const width of [360, 768, 1440]) {
    await desktop.setViewportSize({ width, height: 840 })
    assert.equal(await desktop.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  }
  await desktop.goto(new URL('/inbox', baseUrl).href)
  await desktop.waitForURL('**/login')
  assert.equal((await desktop.request.post(new URL('/api/whatsapp/send', baseUrl).href)).status(), 404)
  console.log('PASS Chromium landing, English/Tamil switch, three widths, unauthenticated inbox redirect and disabled live send')

  if (process.argv[2]) {
    const [first, second] = JSON.parse(await readFile(process.argv[2], 'utf8'))
    async function login(account) {
      const page = await browser.newPage()
      await page.goto(new URL('/login', baseUrl).href)
      await page.locator('#email').fill(account.phone)
      await page.locator('#password').fill(account.password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.waitForURL('**/dashboard')
      return page
    }
    if (process.env.TEAMINBOX_BROWSER_CHECK_PERSISTENCE === 'true') {
      const employee = await login(first.employees[0])
      await employee.goto(new URL(`/inbox?c=${first.conversations[0]}`, baseUrl).href)
      await employee.getByText('Synthetic browser reply', { exact: true }).last().waitFor()
      console.log('PASS previously recorded reply survives app restart')
    } else {
      const [admin, employee, other] = await Promise.all([login(first.owner), login(first.employees[0]), login(second.owner)])
      await admin.getByRole('heading', { name: first.name }).waitFor()
      await other.getByRole('heading', { name: second.name }).waitFor()
      await employee.getByRole('heading', { name: first.name }).waitFor()
      await admin.getByRole('button', { name: 'தமிழ்' }).click()
      await admin.getByText('பணியிடக் கண்ணோட்டம்').waitFor()
      assert.equal(await employee.getByRole('link', { name: 'Manage staff' }).count(), 0)
      assert.equal(await admin.getByRole('link', { name: 'பணியாளர்களை நிர்வகி' }).count(), 1)
      await employee.goto(new URL(`/inbox?c=${first.conversations[0]}`, baseUrl).href)
      await employee.getByLabel('Simulated message').fill('Synthetic browser reply')
      const submitted = employee.waitForResponse(response =>
        new URL(response.url()).pathname === '/api/simulation/messages' &&
        response.request().method() === 'POST'
      )
      await employee.getByRole('button', { name: 'Record message' }).click()
      const response = await submitted
      assert.equal(response.status(), 201, await response.text())
      await employee.locator('p').getByText('Synthetic browser reply', { exact: true }).last().waitFor()
      console.log('PASS simultaneous mobile-number logins, workspace labels, Tamil dashboard, admin controls and inbox reply')
    }
  }
} finally {
  await browser.close()
}
