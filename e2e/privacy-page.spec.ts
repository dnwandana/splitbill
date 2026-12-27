import { spawn } from 'node:child_process'
import process from 'node:process'
import { ANSWERED_NO, ANSWERED_YES, NO_ANSWER } from './consent-state.ts'
import { test, expect, samplePhoto } from './fixtures'
import type { AppFixture } from './fixtures'

const views = (app: AppFixture) =>
  app.umami.filter((send) => send.type === 'event' && !send.payload.name)

test.describe('the switch after a stored "Yes"', () => {
  test.use({ storageState: ANSWERED_YES })

  test('the switch stores one value for Off, and one for On', async ({ page, app }) => {
    await app.open('/privacy')
    const count = page.getByRole('switch', { name: 'Count my visits' })
    await expect(count).toBeChecked()
    await expect.poll(() => app.umami.some(send => send.type === 'event')).toBe(true)
    await expect(page.getByText('On. Without cookies.')).toBeVisible()
    await count.click()
    await expect(page.getByText('Off. This browser sends no statistics.')).toBeVisible()
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'umami.disabled': '1' })
    await page.reload()
    await expect(count).not.toBeChecked()
    await expect(count).toBeEnabled()
    await count.click()
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'splitbill.consent': 'yes' })
    await expect.poll(() => views(app).length).toBe(2)
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect.poll(() => views(app).at(-1)?.payload.url).toBe('https://splitbill.wandana.dev/')
  })

  test('Global Privacy Control does not change the switch', async ({ page, app }) => {
    await page.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })
    )
    await app.open('/privacy')
    expect(await page.evaluate(() => 'globalPrivacyControl' in navigator)).toBe(true)
    const count = page.getByRole('switch', { name: 'Count my visits' })
    await expect(count).toBeEnabled()
    await expect(count).toBeChecked()
    await expect(page.getByText('On. Without cookies.')).toBeVisible()
  })

  test('blocked storage shows no switch, and the page says why', async ({ page, app }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('blocked', 'SecurityError') }
      })
    )
    const reason = page.getByText('Off. Your browser blocks the storage of your answer.', { exact: true })
    await app.open('/privacy')
    await expect(reason).toBeVisible()
    await expect(page.getByRole('switch')).toHaveCount(0)
    // The text stays the same after a change of page in the app.
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.getByRole('link', { name: 'Privacy and switch', exact: true }).click()
    await expect(reason).toBeVisible()
    await expect(page.getByRole('switch')).toHaveCount(0)
    await page.waitForTimeout(600) // the tracker waits 300 ms before a page view
    await expect(page.locator('script[src="/scripts/umami.js"]')).toHaveCount(0)
    expect(app.umami).toEqual([])
  })
})

test.describe('the switch with no answer', () => {
  test.use({ storageState: NO_ANSWER })

  test('a write that fails gives Off for this visit only', async ({ page, app }) => {
    // The reads work, so the page has a switch.
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('blocked', 'SecurityError')
      }
    })
    const count = page.getByRole('switch', { name: 'Count my visits' })
    const reason = page.getByText(
      'Off for this visit only. Your browser blocks the storage of this setting.',
      { exact: true }
    )
    await app.open('/privacy')
    const bar = page.getByRole('region', { name: 'Can SplitBill count your visit and clicks?' })
    await expect(bar).toBeVisible()
    await expect(page.getByText('Off. This browser sends no statistics.')).toBeVisible()
    await count.click()
    await expect(reason).toBeVisible()
    await expect(count).not.toBeChecked()
    await expect(bar).toHaveCount(0)
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.getByRole('link', { name: 'Privacy and switch', exact: true }).click()
    await expect(reason).toBeVisible()
    await page.waitForTimeout(600)
    await expect(page.locator('script[src="/scripts/umami.js"]')).toHaveCount(0)
    expect(app.umami).toEqual([])
  })
})

test.describe('the switch after a stored "No"', () => {
  test.use({ storageState: ANSWERED_NO })

  test('an old Off stays off, and the switch turns the statistics on', async ({ page, app }) => {
    const count = page.getByRole('switch', { name: 'Count my visits' })
    await app.open('/privacy')
    await expect(page.getByText('Off. This browser sends no statistics.')).toBeVisible()
    await expect(count).toBeEnabled()
    await expect(count).not.toBeChecked()
    await expect(page.locator('script[src="/scripts/umami.js"]')).toHaveCount(0)
    await count.click()
    await expect(count).toBeChecked()
    await expect(page.getByText('On. Without cookies.')).toBeVisible()
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'splitbill.consent': 'yes' })
    await expect.poll(() => views(app).length).toBe(1)
    expect(views(app)[0]!.payload.url).toBe('https://splitbill.wandana.dev/privacy')
  })
})

test('Back returns to the step, and the bill stays', async ({ page, app }) => {
  await app.open()
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await page.getByRole('textbox', { name: /name/i }).first().fill('Ana')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.goBack()
  await page.getByRole('link', { name: 'Privacy and switch', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL('https://splitbill.wandana.dev/')
  // "Enter the items by hand" asks for a new bill now, so it does not open the old one.
  await expect(page.getByRole('button', { name: 'Continue your bill' })).toBeVisible()
  // A new page load loses the bill, so the app router opens People.
  await page.evaluate(() =>
    (window as unknown as { useNuxtApp: () => { $router: { push: (to: string) => Promise<unknown> } } })
      .useNuxtApp().$router.push('/?step=people')
  )
  await expect(page.locator('input').last()).toHaveValue('Ana')
})

test('Back after a direct visit opens the start page', async ({ page, app }) => {
  await app.open('/privacy')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Take a photo' })).toBeVisible()
})

test('the page has the facts and safe links', async ({ page, app }) => {
  await app.open('/privacy')
  const text = page.getByRole('main')
  for (const fact of [
    'What happens with your data',
    'removes the location data',
    'OpenRouter sends the photo only to companies that do not keep it.',
    'SplitBill does not store the photo.',
    'The names never leave your browser, except when you share the result.',
    'go out as ranges',
    'the layout changes, the response time to a tap',
    'if you changed a line or the tax',
    'If a file of the page does not load, the browser keeps a time for this tab',
    'After "Yes", Umami uses your IP address for a moment, to make the session id',
    'Umami keeps the statistics for 6 months.',
    'SplitBill stores two values in your browser: your answer about the statistics, and your color theme, when you select Light or Dark. "System" removes the theme.',
    'SplitBill counts a visit with Umami only after you say "Yes", without cookies.',
    '"Yes" also sends the data of this visit from before your answer.',
    'It has the events, the campaign tags, the load times, the layout changes, the response time to a tap, and the time on the page.',
    'Until then, this data stays in this tab.',
    'SplitBill does not read Do Not Track or Global Privacy Control, because it asks you.',
    '"No" stops all later data. Umami gets:',
  ])
    await expect(text).toContainText(fact)
  await expect(text).not.toContainText('"On" and "System" remove them.')
  await expect(text.getByRole('switch')).toHaveCount(1)
  await expect(text.getByRole('combobox', { name: 'Color theme' })).toBeVisible()
  await expect(text.getByText('Color theme', { exact: true })).toBeVisible()
  for (const [name, href] of [
    ['OpenRouter', 'https://openrouter.ai/privacy'],
    ['Umami', 'https://umami.is/privacy']
  ] as const) {
    const link = text.getByRole('link', { name })
    await expect(link).toHaveAttribute('href', href)
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', /noopener/)
  }
})

test('with no Umami id, the page has no switch and no bar', async ({ page }) => {
  // The two projects run at the same time, so each worker needs its own port.
  const port = 3919 + test.info().parallelIndex
  const server = spawn(process.execPath, ['.output/server/index.mjs'], {
    env: {
      ...process.env, PORT: String(port), HOST: '127.0.0.1',
      OPENROUTER_API_KEY: 'dummy', NUXT_PUBLIC_UMAMI_WEBSITE_ID: ''
    }
  })
  try {
    const read = () =>
      fetch(`http://127.0.0.1:${port}/privacy`).then((r) => r.text()).catch(() => '')
    await expect.poll(read).toContain('This site has no statistics.')
    const html = await read()
    expect(html).not.toContain('role="switch"')
    expect(html).toContain(
      'SplitBill stores one value in your browser: your color theme, when you select Light or Dark.'
    )
    expect(html).toContain('&quot;System&quot; removes it.')
    expect(html).not.toContain('stores no data of yours')
    expect(html).toContain('aria-label="Color theme"')
    // The server renders no bar, so only a browser can prove that it stays away.
    await page.goto(`http://127.0.0.1:${port}/privacy`)
    await page.waitForFunction(
      () =>
        (window as unknown as { useNuxtApp?: () => { isHydrating?: boolean } })
          .useNuxtApp?.().isHydrating === false
    )
    await expect(page.getByRole('region', { name: 'Can SplitBill count your visit and clicks?' })).toHaveCount(0)
  } finally {
    server.kill()
  }
})

test('Back returns to the Photo step', async ({ page, app }) => {
  await app.open()
  await page.getByLabel('Choose a photo', { exact: true }).setInputFiles(samplePhoto)
  await expect(page).toHaveURL(/step=photo/)
  await page.getByRole('link', { name: 'Privacy' }).click()
  await expect(page).toHaveURL(/\/privacy$/)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL(/step=photo/)
  await expect(page.getByRole('img', { name: 'The photo of your receipt' })).toBeVisible()
})
