import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

// The fixture sends this origin to the local server.
const ORIGIN = 'https://splitbill.wandana.dev'
const BILL_LIGHT = 'rgb(246, 242, 230)'
const DARK = 'rgb(23, 21, 18)'

for (const [system, stored, canvas] of [
  ['light', 'dark', DARK],
  ['dark', 'light', BILL_LIGHT]
] as const) {
  test(`first paint: the head script sets ${stored} on a ${system} system`, async ({
    app,
    page
  }) => {
    await page.emulateMedia({ colorScheme: system })
    // An init script runs before the head script, so the head script finds the key.
    await page.addInitScript(
      (value) => localStorage.setItem('splitbill.theme', value),
      stored
    )
    // Hydration cannot run, so only the head script can set the attribute.
    await page.route(/\/_nuxt\/.*\.js(\?.*)?$/, (route) => route.abort())
    await page.goto(ORIGIN + '/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', stored)
    await expect(page.locator('body')).toHaveCSS('background-color', canvas)
    // The policy of the production build permits the inline script.
    expect(app.cspViolations).toEqual([])
  })
}

test('An invalid stored value at load gives System', async ({ app, page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('splitbill.theme', 'DARK')
  )
  await page.emulateMedia({ colorScheme: 'dark' })
  await app.open('/')
  await expect(page.locator('html')).not.toHaveAttribute('data-theme')
  await expect(page.locator('body')).toHaveCSS('background-color', DARK)
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('body')).toHaveCSS('background-color', BILL_LIGHT)
})

test.describe('the select on Privacy', () => {
  const KEY = 'splitbill.theme'
  const LIGHT = 'rgb(233, 228, 218)'
  const DARK = 'rgb(23, 21, 18)'
  const VISIT_ONLY = 'For this visit only. Your browser blocks the storage.'
  // The storage also holds the answer of the consent.
  const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY)

  test('before a choice, the select shows System and the app writes no key', async ({
    app,
    page
  }) => {
    await app.open('/privacy')
    const select = page.getByRole('combobox', { name: 'Color theme' })
    await expect(select).toBeEnabled()
    await expect(select).toHaveValue('system')
    await expect(select.locator('option')).toHaveText([
      'System theme',
      'Light theme',
      'Dark theme'
    ])
    await expect(select).toHaveAccessibleDescription('')
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.*/)
    expect(await stored(page)).toBeNull()
  })

  test('the server sends the select disabled', async ({ request }) => {
    const html = await (
      await request.get('http://127.0.0.1:3918/privacy')
    ).text()
    const tag =
      /<select[^>]*aria-label="Color theme"[^>]*>/.exec(html)?.[0] ?? ''
    expect(tag).toContain(' disabled')
    expect(html).not.toContain('data-theme=')
  })

  for (const [system, choice, before, after] of [
    ['light', 'dark', LIGHT, DARK],
    ['dark', 'light', DARK, LIGHT]
  ] as const) {
    test(`${choice} on a ${system} system changes the canvas and stays after a reload`, async ({
      app,
      page
    }) => {
      await page.emulateMedia({ colorScheme: system })
      await app.open('/privacy')
      const select = page.getByRole('combobox', { name: 'Color theme' })
      const body = page.locator('body')
      await expect(body).toHaveCSS('background-color', before)
      await select.selectOption(choice)
      await expect(body).toHaveCSS('background-color', after)
      await expect(page.locator('html')).toHaveAttribute('data-theme', choice)
      expect(await stored(page)).toBe(choice)
      await expect(select).toHaveAccessibleDescription('')

      await page.reload()
      await expect(select).toHaveValue(choice)
      await expect(body).toHaveCSS('background-color', after)
    })
  }

  test('System removes the key and follows the system setting again', async ({
    app,
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await app.open('/privacy')
    const select = page.getByRole('combobox', { name: 'Color theme' })
    const body = page.locator('body')
    await select.selectOption('dark')
    await expect(body).toHaveCSS('background-color', DARK)
    await select.selectOption('system')
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.*/)
    expect(await stored(page)).toBeNull()
    await expect(body).toHaveCSS('background-color', LIGHT)
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(body).toHaveCSS('background-color', DARK)
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(body).toHaveCSS('background-color', LIGHT)
  })

  test('blocked storage gives the theme for this visit only', async ({
    app,
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError')
        }
      })
    )
    await app.open('/privacy')
    const select = page.getByRole('combobox', { name: 'Color theme' })
    await select.selectOption('dark')
    await expect(page.locator('body')).toHaveCSS('background-color', DARK)
    await expect(page.getByText(VISIT_ONLY)).toBeVisible()
    await expect(select).toHaveAccessibleDescription(VISIT_ONLY)
    // The select and the text stay the same after a change of page in the app.
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.getByRole('link', { name: /Privacy/ }).click()
    await expect(select).toHaveValue('dark')
    await expect(page.getByText(VISIT_ONLY)).toBeVisible()
    await expect(page.locator('body')).toHaveCSS('background-color', DARK)
  })

  test('a removal that fails gives System for this visit only', async ({
    app,
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.addInitScript((key) => {
      localStorage.setItem(key, 'dark')
      Storage.prototype.removeItem = () => {
        throw new DOMException('blocked', 'SecurityError')
      }
    }, KEY)
    await app.open('/privacy')
    const select = page.getByRole('combobox', { name: 'Color theme' })
    await expect(select).toHaveValue('dark')
    await select.selectOption('system')
    await expect(page.locator('body')).toHaveCSS('background-color', LIGHT)
    await expect(select).toHaveAccessibleDescription(VISIT_ONLY)
  })
})

test.describe('another tab', () => {
  const LIGHT = 'rgb(246, 242, 230)'
  const DARK = 'rgb(23, 21, 18)'

  test.beforeEach(async ({ app, page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await app.open()
    await page.getByRole('button', { name: 'Enter the items by hand' }).click()
    await expect(page).toHaveURL(/step=people/)
  })

  test('a step follows a change of the key', async ({ page }) => {
    const html = page.locator('html')
    const body = page.locator('body')
    await expect(body).toHaveCSS('background-color', LIGHT)

    // The event has a false new value. The listener must read the key again.
    await page.evaluate(() => {
      localStorage.setItem('splitbill.theme', 'dark')
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'splitbill.theme',
          newValue: 'light'
        })
      )
    })
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await expect(body).toHaveCSS('background-color', DARK)

    await page.evaluate(() => {
      localStorage.setItem('splitbill.theme', 'light')
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'splitbill.theme',
          newValue: 'light'
        })
      )
    })
    await expect(html).toHaveAttribute('data-theme', 'light')
    await expect(body).toHaveCSS('background-color', LIGHT)

    await page.evaluate(() => {
      localStorage.removeItem('splitbill.theme')
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'splitbill.theme', newValue: null })
      )
    })
    await expect(html).not.toHaveAttribute('data-theme', /.*/)
  })

  test('an invalid value, and a clear, give System', async ({ page }) => {
    const html = page.locator('html')
    const dark = () =>
      page.evaluate(() => {
        localStorage.setItem('splitbill.theme', 'dark')
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'splitbill.theme',
            newValue: 'dark'
          })
        )
      })

    await dark()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await page.evaluate(() => {
      localStorage.setItem('splitbill.theme', 'dark" x="')
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'splitbill.theme',
          newValue: 'dark" x="'
        })
      )
    })
    await expect(html).not.toHaveAttribute('data-theme', /.*/)
    await expect(page.locator('body')).toHaveCSS('background-color', LIGHT)

    await dark()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await page.evaluate(() => {
      localStorage.clear()
      window.dispatchEvent(
        new StorageEvent('storage', { key: null, newValue: null })
      )
    })
    await expect(html).not.toHaveAttribute('data-theme', /.*/)
  })

  test('a tab from the back/forward cache reads the key again', async ({
    page
  }) => {
    const html = page.locator('html')
    // This tab was in the cache, so it got no storage event.
    await page.evaluate(() => {
      localStorage.setItem('splitbill.theme', 'dark')
      window.dispatchEvent(
        new PageTransitionEvent('pageshow', { persisted: false })
      )
    })
    await expect(page.getByLabel('Add a name')).toBeVisible()
    await expect(html).not.toHaveAttribute('data-theme', /.*/)

    await page.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent('pageshow', { persisted: true })
      )
    })
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('body')).toHaveCSS('background-color', DARK)
  })

  test('the select on Privacy shows the new choice', async ({ page }) => {
    await page.goBack()
    await page.getByRole('link', { name: /^Privacy and/ }).click()
    const select = page.getByRole('combobox', { name: 'Color theme' })
    await expect(select).toHaveValue('system')
    await page.evaluate(() => {
      localStorage.setItem('splitbill.theme', 'dark')
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'splitbill.theme',
          newValue: 'dark'
        })
      )
    })
    await expect(select).toHaveValue('dark')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  })
})

test.describe('the select on Start', () => {
  const LIGHT = 'rgb(246, 242, 230)'
  const DARK = 'rgb(23, 21, 18)'
  const VISIT_ONLY = 'For this visit only. Your browser blocks the storage.'

  for (const [system, choice, before, after] of [
    ['light', 'dark', LIGHT, DARK],
    ['dark', 'light', DARK, LIGHT]
  ] as const) {
    test(`${choice} on a ${system} system changes Start and a step`, async ({
      app,
      page
    }) => {
      await page.emulateMedia({ colorScheme: system })
      await app.open()
      const body = page.locator('body')
      await expect(body).toHaveCSS('background-color', before)
      await page
        .getByRole('combobox', { name: 'Color theme' })
        .selectOption(choice)
      await expect(body).toHaveCSS('background-color', after)
      await expect(page.locator('html')).toHaveAttribute('data-theme', choice)
      expect(
        await page.evaluate(() => localStorage.getItem('splitbill.theme'))
      ).toBe(choice)

      await page
        .getByRole('button', { name: 'Enter the items by hand' })
        .click()
      await expect(page).toHaveURL(/step=people/)
      await expect(page.locator('html')).toHaveAttribute('data-theme', choice)
      await expect(body).toHaveCSS('background-color', after)
    })
  }

  test('with blocked storage, Dark on Start shows on Privacy for this visit only', async ({
    app,
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError')
        }
      })
    )
    await app.open()
    await page
      .getByRole('combobox', { name: 'Color theme' })
      .selectOption('dark')
    await expect(page.locator('body')).toHaveCSS('background-color', DARK)
    await expect(page.getByText(VISIT_ONLY)).toHaveCount(0)

    await page.getByRole('link', { name: /Privacy/ }).click()
    await expect(page).toHaveURL(/\/privacy/)
    await expect(
      page.getByRole('combobox', { name: 'Color theme' })
    ).toHaveValue('dark')
    await expect(page.getByText(VISIT_ONLY)).toBeVisible()
    await expect(page.locator('body')).toHaveCSS('background-color', DARK)
  })
})
