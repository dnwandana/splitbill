import { spawn } from 'node:child_process'
import process from 'node:process'
import { test, expect, samplePhoto } from './fixtures'

test('the switch stores one value for Off, and none for On', async ({ page, app }) => {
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
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
  const views = () => app.umami.filter(send => send.type === 'event' && !send.payload.name)
  await expect.poll(() => views().length).toBe(2)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect.poll(() => views().at(-1)?.payload.url).toBe('https://splitbill.wandana.dev/')
})

test('Global Privacy Control disables the switch', async ({ page, app }) => {
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })
  )
  await app.open('/privacy')
  await expect(page.getByText('Off, from your browser setting')).toBeVisible()
  await expect(page.getByRole('switch')).toBeDisabled()
})

test('blocked storage gives Off for this visit only', async ({ page, app }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('blocked', 'SecurityError') }
    })
  )
  await app.open('/privacy')
  await page.getByRole('switch', { name: 'Count my visits' }).click()
  await expect(page.getByText('Off for this visit only.')).toBeVisible()
  // The text stays the same after a change of page in the app.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('link', { name: /Privacy/ }).click()
  await expect(page.getByText('Off for this visit only.')).toBeVisible()
})

test('Back returns to the step, and the bill stays', async ({ page, app }) => {
  await app.open()
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await page.getByRole('textbox', { name: /name/i }).first().fill('Ana')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.goBack()
  await page.getByRole('link', { name: /Privacy/ }).click()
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
    'Umami uses your IP address for a moment',
    'Umami keeps the statistics for 6 months.',
    'SplitBill stores two values in your browser: "Off", when you turn the switch off, and your color theme, when you select Light or Dark. "On" and "System" remove them.'
  ])
    await expect(text).toContainText(fact)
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

test('with no Umami id, the page has no switch', async () => {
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
