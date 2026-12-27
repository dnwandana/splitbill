import type { Page } from '@playwright/test'
import { ANSWERED_YES } from './consent-state.ts'
import { test, expect, samplePhoto, sampleReceipt } from './fixtures'
import type { AppFixture } from './fixtures'

const PEOPLE = ['Zebulon', 'Quintessa']

// Spec 8.4. This list is not an import from the source, so that the test is independent.
const SECONDS = ['0-5', '6-10', '11-20', '21+']
const PERMITTED: Record<string, Record<string, string[]>> = {
  'photo-selected': { source: ['camera', 'file'] },
  'manual-started': {},
  'parse-success': { seconds: SECONDS, items: ['1-5', '6-10', '11-20', '21+'] },
  'parse-failed': {
    reason: ['too-large', 'not-readable', 'busy', 'limit', 'timeout', 'service', 'network', 'other']
  },
  'people-done': { people: ['1-2', '3-4', '5-8', '9+'] },
  'review-done': { edited: ['yes', 'no'] },
  'assign-done': {},
  'split-shared': { method: ['sheet', 'copy'], target: ['everyone', 'person'] },
  'split-restarted': {}
}

const HEADERS = {
  'content-security-policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://gateway.umami.is; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
  'x-frame-options': 'SAMEORIGIN',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin'
}
const SERVER = 'http://127.0.0.1:3918'

/** Splits the sample receipt between two persons, from the start page to Results. */
async function splitBill(page: Page) {
  await page.getByLabel('Choose a photo', { exact: true }).setInputFiles(samplePhoto)
  await page.getByRole('button', { name: 'Use this photo' }).click()
  for (const name of PEOPLE) {
    await page.getByRole('textbox', { name: /name/i }).first().fill(name)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
  }
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await page.getByRole('button', { name: 'Check the items' }).click()
  await page.getByRole('button', { name: 'The items are correct' }).click()
  for (const item of sampleReceipt.items)
    for (const name of PEOPLE)
      await page.getByRole('group', { name: item.name }).getByRole('button', { name }).click()
  await page.getByRole('button', { name: 'See who pays what' }).click()
  await expect(page).toHaveURL(/step=results/)
}

/** Makes the tracker send the load times. It does this when the page gets hidden. */
async function hidePage(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(600)
}

const trackerIsReady = (page: Page) => page.waitForFunction(() => 'umami' in window)

const pageViews = (app: AppFixture) =>
  app.umami.filter((send) => send.type === 'event' && !send.payload.name)

/** Turns the switch off on the privacy page, and then splits a bill. Returns the count of sends before. */
async function turnOffAndSplit(page: Page, app: AppFixture): Promise<number> {
  await app.open('/privacy')
  await expect.poll(() => pageViews(app).length).toBe(1)
  await trackerIsReady(page)
  const count = page.getByRole('switch', { name: 'Count my visits' })
  await count.click()
  await expect(count).not.toBeChecked()
  const before = app.umami.length
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await splitBill(page)
  await hidePage(page)
  return before
}

test.describe('the sends after a stored "Yes"', () => {
  test.use({ storageState: ANSWERED_YES })

  test('Umami gets only permitted events, one page view, and no content of the bill', async ({ page, app }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    // With no share sheet, "Copy the text" is the way to share.
    await page.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined })
    )
    await app.open()
    await splitBill(page)
    await page.getByRole('button', { name: 'Copy the text', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Split another bill' }).click()
    await expect(page).toHaveURL('https://splitbill.wandana.dev/')
    await hidePage(page)

    // The positive control of the tests that expect no send.
    expect(app.umami.filter((send) => send.type === 'performance').length).toBeGreaterThan(0)

    expect(pageViews(app)).toHaveLength(1)
    expect(pageViews(app)[0]!.payload.url).toBe('https://splitbill.wandana.dev/')

    const events = app.umami.filter((send) => send.type === 'event' && send.payload.name)
    expect(events.map((send) => send.payload.name)).toEqual([
      'photo-selected',
      'parse-success',
      'people-done',
      'review-done',
      'assign-done',
      'split-shared',
      'split-restarted'
    ])
    for (const { payload } of events) {
      const name = payload.name as string
      expect(Object.keys(PERMITTED), name).toContain(name)
      const data = (payload.data ?? {}) as Record<string, string>
      expect(Object.keys(data).sort(), name).toEqual(Object.keys(PERMITTED[name]!).sort())
      for (const [key, value] of Object.entries(data))
        expect(PERMITTED[name]![key], `${name}.${key}`).toContain(value)
    }

    // A load time such as 118.8 contains the amount 18.8, so the measured numbers do not count.
    const all = app.umami
      .map(({ type, payload }) =>
        JSON.stringify(payload, (_, value) =>
          type === 'performance' && typeof value === 'number' ? undefined : value
        )
      )
      .join('\n')
    const content = [
      ...PEOPLE,
      ...sampleReceipt.items.map((item) => item.name),
      samplePhoto.name,
      '206.8',
      '103.4',
      '18.8',
      'step='
    ]
    for (const text of content) expect(all).not.toContain(text)
  })

  test('the switch stops all sends, also after a reload', async ({ page, app }) => {
    const before = await turnOffAndSplit(page, app)
    // The bill makes the browser ask before the reload.
    page.on('dialog', (dialog) => void dialog.accept())
    await page.reload()
    await expect(page.getByRole('button', { name: 'Enter the items by hand' })).toBeVisible()
    await expect(page.locator('script[src="/scripts/umami.js"]')).toHaveCount(0)
    await hidePage(page)
    expect(app.umami.length).toBe(before)
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'umami.disabled': '1' })
  })

  for (const [label, signal, value] of [
    ['Do Not Track', 'doNotTrack', '1'],
    ['Global Privacy Control', 'globalPrivacyControl', true]
  ] as const) {
    test(`${label} does not stop the sends after a stored "Yes"`, async ({ page, app }) => {
      await page.addInitScript(
        ([signal, value]) => Object.defineProperty(Navigator.prototype, signal, { get: () => value }),
        [signal, value] as const
      )
      await app.open()
      const seen = await page.evaluate(
        (key) => (navigator as unknown as Record<string, unknown>)[key],
        signal
      )
      expect(seen).toBe(value)
      await trackerIsReady(page)
      await splitBill(page)
      await hidePage(page)
      expect(pageViews(app)).toHaveLength(1)
      expect(app.umami.map((send) => send.payload.name)).toContain('assign-done')
      expect(app.umami.filter((send) => send.type === 'performance').length).toBeGreaterThan(0)
    })
  }

  test('blocked storage sends nothing', async ({ page, app }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('blocked', 'SecurityError') }
      })
    )
    await app.open()
    await splitBill(page)
    await hidePage(page)
    await expect(page.locator('script[src="/scripts/umami.js"]')).toHaveCount(0)
    expect(app.umami).toEqual([])
  })

  test('a "No" that the browser cannot store stops all sends of this visit', async ({ page, app }) => {
    await page.addInitScript(() => {
      const fail = () => {
        throw new DOMException('blocked', 'SecurityError')
      }
      Storage.prototype.setItem = fail
      Storage.prototype.removeItem = fail
    })
    const before = await turnOffAndSplit(page, app)
    expect(app.umami.length).toBe(before)
  })
})

test('pages and files have the 4 headers, and a parse error has the 4 names', async ({ request }) => {
  const html = await (await request.get(`${SERVER}/`)).text()
  const asset = html.match(/\/_nuxt\/[\w.-]+\.js/)![0]
  for (const path of ['/', '/privacy', '/scripts/umami.js', asset]) {
    const reply = await request.get(SERVER + path)
    expect(reply.status(), path).toBe(200)
    expect(reply.headers(), path).toMatchObject(HEADERS)
  }
  const error = await request.post(`${SERVER}/api/parse`, { multipart: { other: '' } })
  expect(error.status()).toBe(400)
  for (const name of Object.keys(HEADERS)) expect(error.headers()).toHaveProperty(name)
})

test.describe('the tracker after a stored "Yes"', () => {
  test.use({ storageState: ANSWERED_YES })

  test('the full flow has no CSP violation and no request to a different host', async ({ page, app }) => {
    await app.open()
    await splitBill(page)
    // The bill makes the browser ask before the page goes.
    page.on('dialog', (dialog) => void dialog.accept())
    await page.goto('https://splitbill.wandana.dev/privacy')
    await hidePage(page)
    // With no tracker, "no violation" is also true.
    await expect.poll(() => app.umami.length).toBeGreaterThan(0)
    expect(app.cspViolations).toEqual([])
    expect(app.blockedHosts).toEqual([])
  })

  for (const [label, pattern] of [
    ['umami.js', '**/scripts/umami.js'],
    ['the gateway', 'https://gateway.umami.is/**']
  ] as const) {
    test(`an ad blocker that stops ${label} does not stop the bill`, async ({ page, app }) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      let blocked = 0
      await page.route(pattern, (route) => {
        blocked++
        return route.abort('blockedbyclient')
      })
      await app.open()
      await splitBill(page)
      await hidePage(page)
      expect(blocked).toBeGreaterThan(0)
      expect(errors).toEqual([])
      await expect(page.getByRole('alert')).toHaveCount(0)
      await expect(page.getByTestId('paper').first()).toContainText('$103.40')
    })
  }
})
