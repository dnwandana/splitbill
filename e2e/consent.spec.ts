import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import type { AppFixture } from './fixtures'
import { ANSWERED_NO, NO_ANSWER } from './consent-state'
import { addPeople, assignAll, choosePhoto, SAMPLE_SHARES } from './walk'

const ORIGIN = 'https://splitbill.wandana.dev'
const QUESTION = 'Can SplitBill count your visit and clicks?'

const bar = (page: Page) => page.getByRole('region', { name: QUESTION })
const answer = (page: Page, name: 'Yes' | 'No') => bar(page).getByRole('button', { name, exact: true })
const script = (page: Page) => page.locator('script[src="/scripts/umami.js"]')
const count = (page: Page) => page.getByRole('switch', { name: 'Count my visits' })
const byHand = (page: Page) => page.getByRole('button', { name: 'Enter the items by hand' })
const pageLink = (page: Page) => page.getByRole('main').getByRole('link', { name: /Privacy/ })

const views = (app: AppFixture) =>
  app.umami.filter((send) => send.type === 'event' && !send.payload.name)
const names = (app: AppFixture) => app.umami.map((send) => send.payload.name).filter(Boolean)
// The tracker waits 300 ms before a page view.
const settle = (page: Page) => page.waitForTimeout(600)

const stored = (page: Page) =>
  page.evaluate(() => ({
    consent: localStorage.getItem('splitbill.consent'),
    disabled: localStorage.getItem('umami.disabled')
  }))

test.use({ storageState: NO_ANSWER })

test('nothing goes to Umami before an answer', async ({ page, app }) => {
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('umami')) requests.push(request.url())
  })
  await app.open('/?utm_source=chat')
  await expect(bar(page)).toBeVisible()
  await expect(bar(page)).toContainText(
    'No cookies, no ads. Your names, items, and amounts are not counted.'
  )
  await expect(bar(page)).not.toBeFocused()
  await byHand(page).click()
  await expect(page).toHaveURL(/step=people/)
  await expect(bar(page)).toBeVisible()
  await settle(page)
  await expect(script(page)).toHaveCount(0)
  expect(requests).toEqual([])
  expect(app.umami).toEqual([])
})

test('the server renders no bar', async ({ request }) => {
  const html = await (await request.get('http://127.0.0.1:3918/')).text()
  expect(html).toContain('Enter the items by hand')
  expect(html).not.toContain(QUESTION)
})

test('"Yes" on Start sends one page view with the campaign tags', async ({ page, app }) => {
  await app.open('/?utm_source=chat&name=Ana')
  await answer(page, 'Yes').click()
  await expect(bar(page)).toHaveCount(0)
  await expect.poll(() => views(app).length).toBe(1)
  expect(views(app)[0]!.payload.url).toBe(`${ORIGIN}/?utm_source=chat`)
  expect(await stored(page)).toEqual({ consent: 'yes', disabled: null })
})

test('"Yes" loads the tracker also when the browser is never idle', async ({ page, app }) => {
  // A busy browser runs an idle callback only after its timeout.
  await page.addInitScript(() => {
    window.requestIdleCallback = (callback, options) =>
      options?.timeout
        ? window.setTimeout(
            () => callback({ didTimeout: true, timeRemaining: () => 0 }),
            options.timeout
          )
        : 0
  })
  await app.open()
  await answer(page, 'Yes').click()
  await expect.poll(() => views(app).length).toBe(1)
})

test('"Yes" on Review sends the page view, the tags, and the earlier events', async ({ page, app }) => {
  await app.open('/?utm_source=chat')
  await choosePhoto(page)
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await addPeople(page, ['Ana', 'Ben'])
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page).toHaveURL(/step=review/)
  expect(app.umami).toEqual([])

  await answer(page, 'Yes').click()
  await expect.poll(() => names(app)).toEqual(['photo-selected', 'parse-success', 'people-done'])
  await expect.poll(() => views(app).length).toBe(1)
  expect(views(app)[0]!.payload.url).toBe(`${ORIGIN}/?utm_source=chat`)
  await settle(page)
  expect(views(app)).toHaveLength(1)
})

test('"No" sends nothing, and the next load does not ask again', async ({ page, app }) => {
  await app.open()
  await answer(page, 'No').click()
  await expect(bar(page)).toHaveCount(0)
  expect(await stored(page)).toEqual({ consent: null, disabled: '1' })
  await app.open()
  await byHand(page).click()
  await expect(page).toHaveURL(/step=people/)
  await settle(page)
  await expect(bar(page)).toHaveCount(0)
  await expect(script(page)).toHaveCount(0)
  expect(app.umami).toEqual([])
})

for (const [label, signal, value] of [
  ['Do Not Track', 'doNotTrack', '1'],
  ['Global Privacy Control', 'globalPrivacyControl', true]
] as const) {
  test(`"Yes" with ${label} sends data`, async ({ page, app }) => {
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
    await answer(page, 'Yes').click()
    await expect.poll(() => views(app).length).toBe(1)
    await byHand(page).click()
    await expect.poll(() => names(app)).toEqual(['manual-started'])
  })
}

test.describe('an old "Off"', () => {
  test.use({ storageState: ANSWERED_NO })

  test('shows no bar, and the switch turns the statistics on', async ({ page, app }) => {
    await app.open('/privacy')
    await expect(count(page)).toBeEnabled()
    await expect(count(page)).not.toBeChecked()
    await expect(bar(page)).toHaveCount(0)
    await count(page).click()
    await expect(count(page)).toBeChecked()
    await expect.poll(() => views(app).length).toBe(1)
    expect(await stored(page)).toEqual({ consent: 'yes', disabled: null })
  })
})

test('"No", then "Yes" in one document sends no earlier event and no saved tag', async ({ page, app }) => {
  await app.open('/?utm_source=chat')
  await byHand(page).click()
  await expect(page).toHaveURL(/step=people/)
  await answer(page, 'No').click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  // People also has a link "Privacy", so wait for Start.
  await expect(byHand(page)).toBeVisible()
  await pageLink(page).click()
  await expect(page).toHaveURL(/\/privacy$/)
  await count(page).click()
  await expect.poll(() => views(app).length).toBe(1)
  await settle(page)
  expect(views(app).map((send) => send.payload.url)).toEqual([`${ORIGIN}/privacy`])
  expect(names(app)).toEqual([])
})

/** Changes the storage as a second tab does. A null value removes the key. */
async function otherTab(page: Page, values: Record<string, string | null>, key: string | null) {
  await page.evaluate(
    ([values, key]) => {
      for (const [name, value] of Object.entries(values)) {
        if (value === null) localStorage.removeItem(name)
        else localStorage.setItem(name, value)
      }
      window.dispatchEvent(new StorageEvent('storage', { key }))
    },
    [values, key] as const
  )
}

test('the bar, the switch, and a second tab agree', async ({ page, app }) => {
  await app.open('/privacy')
  await expect(bar(page)).toBeVisible()
  await expect(count(page)).not.toBeChecked()
  await answer(page, 'Yes').click()
  await expect(count(page)).toBeChecked()
  await expect(bar(page)).toHaveCount(0)

  await otherTab(page, { 'umami.disabled': '1', 'splitbill.consent': null }, 'umami.disabled')
  await expect(count(page)).not.toBeChecked()
  await expect(bar(page)).toHaveCount(0)

  // The other tab clears the storage, so there is no answer.
  await otherTab(page, { 'umami.disabled': null }, null)
  await expect(bar(page)).toBeVisible()
  await expect(count(page)).not.toBeChecked()

  await otherTab(page, { 'splitbill.consent': 'yes' }, 'splitbill.consent')
  await expect(bar(page)).toHaveCount(0)
  await expect(count(page)).toBeChecked()

  await otherTab(page, { 'splitbill.consent': null }, null)
  await expect(bar(page)).toBeVisible()
  await count(page).click()
  await expect(count(page)).toBeChecked()
  await expect(bar(page)).toHaveCount(0)
  expect(app.cspViolations).toEqual([])
})

test('a tab from the back/forward cache reads the answer again', async ({ page, app }) => {
  await app.open('/privacy')
  await expect(bar(page)).toBeVisible()
  // This tab was in the cache, so it got no storage event.
  await page.evaluate(() => {
    localStorage.setItem('umami.disabled', '1')
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }))
  })
  await settle(page)
  await expect(bar(page)).toBeVisible()
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  )
  await expect(bar(page)).toHaveCount(0)
})

test('"No" while the tracker loads, then "Yes", starts the tracker again', async ({ page, app }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(
    '**/scripts/umami.js',
    async (route) => {
      await held
      await route.fallback()
    },
    { times: 1 }
  )
  await app.open('/privacy')
  await count(page).click()
  await expect(script(page)).toHaveCount(1)
  await otherTab(page, { 'umami.disabled': '1', 'splitbill.consent': null }, 'umami.disabled')
  await expect(count(page)).not.toBeChecked()
  const loaded = page.waitForEvent('requestfinished', (request) => request.url().endsWith('/scripts/umami.js'))
  release()
  await loaded
  await settle(page)
  expect(app.umami).toEqual([])

  await count(page).click()
  await expect.poll(() => views(app).length).toBe(1)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await byHand(page).click()
  await expect.poll(() => names(app)).toEqual(['manual-started'])
  // The first run of the tracker holds the URL of its start, so its functions must not stay.
  expect(app.umami.find((send) => send.payload.name)!.payload.url).toBe(`${ORIGIN}/`)
  await settle(page)
  expect(views(app).map((send) => send.payload.url)).toEqual([`${ORIGIN}/privacy`, `${ORIGIN}/`])
})

test('after a failed load of the tracker, the next "Yes" tries again', async ({ page, app }) => {
  await page.route('**/scripts/umami.js', (route) => route.abort('connectionfailed'), { times: 1 })
  await app.open('/privacy')
  const failed = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/scripts/umami.js'))
  await count(page).click()
  await failed
  await count(page).click()
  await expect(count(page)).not.toBeChecked()
  await count(page).click()
  await expect.poll(() => views(app).length).toBe(1)
  await settle(page)
  expect(views(app)).toHaveLength(1)
  await expect(script(page)).toHaveCount(1)
})

test('blocked storage shows no bar and no switch', async ({ page, app }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('blocked', 'SecurityError') }
    })
  )
  await app.open()
  await pageLink(page).click()
  await expect(
    page.getByText('Off. Your browser blocks the storage of your answer.', { exact: true })
  ).toBeVisible()
  await expect(count(page)).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  await settle(page)
  await expect(script(page)).toHaveCount(0)
  expect(app.umami).toEqual([])
})

for (const place of ['Start', 'Privacy', 'People'] as const) {
  test(`a keyboard answer on ${place} moves the focus to the heading with no scroll`, async ({ page, app }) => {
    await app.open(place === 'Privacy' ? '/privacy' : '/')
    if (place === 'People') {
      await byHand(page).click()
      await expect(page).toHaveURL(/step=people/)
    }
    await answer(page, 'No').focus()
    await page.keyboard.press('Tab')
    await expect(answer(page, 'Yes')).toBeFocused()
    const before = await page.evaluate(() => window.scrollY)
    await page.keyboard.press('Enter')
    await expect(bar(page)).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    // The page gets shorter without the bar, so the browser can reduce the scroll position.
    const [after, last] = await page.evaluate(() => {
      const root = document.documentElement
      return [window.scrollY, root.scrollHeight - root.clientHeight] as const
    })
    expect(Math.abs(after - Math.min(before, last))).toBeLessThanOrEqual(1)
  })
}

test('an answer does not take the focus from a control outside the bar', async ({ page, app }) => {
  await app.open()
  const currency = page.getByRole('combobox', { name: 'Currency' })
  await currency.focus()
  // A click from a script does not move the focus.
  await answer(page, 'No').evaluate((button: HTMLElement) => button.click())
  await expect(bar(page)).toHaveCount(0)
  await expect(currency).toBeFocused()
})

test('two fast clicks on "Yes" give one script and one page view', async ({ page, app }) => {
  await app.open()
  // The two clicks come before the next render, so the second click also reaches the button.
  await answer(page, 'Yes').evaluate((button: HTMLElement) => {
    button.click()
    button.click()
  })
  await expect(bar(page)).toHaveCount(0)
  await expect.poll(() => views(app).length).toBe(1)
  await settle(page)
  expect(views(app)).toHaveLength(1)
  await expect(script(page)).toHaveCount(1)
})

test('an ad blocker that stops umami.js after "Yes" does not stop the bill', async ({ page, app }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  let blocked = 0
  await page.route('**/scripts/umami.js', (route) => {
    blocked++
    return route.abort('blockedbyclient')
  })
  await app.open()
  await answer(page, 'Yes').click()
  await expect(bar(page)).toHaveCount(0)
  await expect.poll(() => blocked).toBeGreaterThan(0)
  await byHand(page).click()
  await addPeople(page, ['Ana'])
  await expect(page.getByLabel('Name of person 1')).toHaveValue('Ana')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(errors).toEqual([])
  expect(app.umami).toEqual([])
})

for (const colorScheme of ['light', 'dark'] as const) {
  for (const path of ['/', '/privacy']) {
    test(`the bar on ${path} has the correct look, and axe finds no serious problem, ${colorScheme}`, async ({ page, app }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await app.open(path)
      await expect(bar(page)).toBeVisible()
      const card = { '/': 'rgb(255, 254, 248)', '/privacy': 'rgb(255, 253, 248)' }[path]!
      await expect(bar(page)).toHaveCSS(
        'background-color',
        colorScheme === 'dark' ? 'rgb(38, 35, 32)' : card
      )
      await expect(bar(page)).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
      // The class changes the canvas of the page, so Privacy must not get it.
      await expect(page.locator('section.bill-view')).toHaveCount(path === '/' ? 1 : 0)

      const link = bar(page).getByRole('link', { name: 'Privacy', exact: true })
      await expect(link).toHaveCount(path === '/' ? 1 : 0)
      if (path === '/') expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)

      const look = (name: 'Yes' | 'No') =>
        answer(page, name).evaluate((node) => {
          const { color, backgroundColor, borderTopColor, fontWeight, fontSize } = getComputedStyle(node)
          return { color, backgroundColor, borderTopColor, fontWeight, fontSize }
        })
      expect(await look('Yes')).toEqual(await look('No'))
      const no = (await answer(page, 'No').boundingBox())!
      const yes = (await answer(page, 'Yes').boundingBox())!
      expect(no.height).toBeGreaterThanOrEqual(44)
      expect(yes.height).toBeGreaterThanOrEqual(44)
      expect(Math.abs(yes.width - no.width)).toBeLessThanOrEqual(1)
      expect(yes.y).toBe(no.y)
      expect(yes.x).toBeGreaterThan(no.x)

      const text = (await bar(page).getByText('No cookies, no ads.').boundingBox())!
      if (page.viewportSize()!.width >= 1024) {
        expect(no.x).toBeGreaterThanOrEqual(text.x + text.width)
        expect(yes.x + yes.width - text.x).toBeLessThanOrEqual(1145)
      } else {
        expect(no.y).toBeGreaterThanOrEqual(text.y + text.height)
      }

      const { violations } = await new AxeBuilder({ page }).analyze()
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((node) => node.target).join(' | ')}`)).toEqual([])

      await page.emulateMedia({ media: 'print' })
      await expect(bar(page)).toBeHidden()
    })
  }
}

test.describe('the link to the switch', () => {
  test.use({ storageState: ANSWERED_NO })

  test('each step has one link, the link keeps the bill, and Back returns to the step', async ({ app, page }) => {
    const main = page.getByRole('main')
    const link = main.getByRole('link', { name: 'Privacy', exact: true })
    const button = (name: string) => page.getByRole('button', { name, exact: true })

    async function visitSwitch(step: string) {
      await expect(page).toHaveURL(new RegExp(`step=${step}$`))
      await expect(link).toHaveCount(1)
      await expect(page.getByTestId('paper').getByRole('link')).toHaveCount(0)
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await link.click()
      await expect(page).toHaveURL(/\/privacy$/)
      await expect(page.getByRole('switch', { name: 'Count my visits' })).not.toBeChecked()
      await page.goBack()
      await expect(page).toHaveURL(new RegExp(`step=${step}$`))
    }

    await app.open()
    await choosePhoto(page)
    await visitSwitch('photo')
    await expect(page.getByRole('img', { name: 'The photo of your receipt' })).toBeVisible()

    await button('Use this photo').click()
    await addPeople(page, ['Ana', 'Ben', 'Chloe'])
    await visitSwitch('people')
    await expect(page.getByLabel('Name of person 3')).toHaveValue('Chloe')

    await button('Check the items').click()
    await visitSwitch('review')
    await expect(main).toContainText('Nasi Goreng Special')

    await button('The items are correct').click()
    await assignAll(page, SAMPLE_SHARES)
    await visitSwitch('assign')
    await expect(button('See who pays what')).toBeVisible()

    await button('See who pays what').click()
    await visitSwitch('results')
    await expect(main).toContainText('$62.70')
    expect(app.parseCalls()).toBe(1)
  })
})
