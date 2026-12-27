import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { test, expect, samplePhoto, sampleReceipt, type AppFixture } from './fixtures'
import { addPeople as typePeople, assignAll, choosePhoto as setPhoto, openPeople, openReview, SAMPLE_SHARES } from './walk'

const EIGHT = ['Ana', 'Ben', 'Chloe', 'Dewi', 'Eko', 'Maximilian', 'Gita', 'Hadi']
const PHONE = { width: 360, height: 740 }
const DESKTOP = { width: 1280, height: 800 }
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const heading = (page: Page) => page.getByRole('heading', { level: 1 })

/** Presses Tab until the control has the focus. Fails after 80 presses. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeAttached()
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate(node => node === document.activeElement)) return
    await page.keyboard.press('Tab')
  }
  throw new Error('Tab does not reach the control')
}

async function press(page: Page, name: string | RegExp) {
  await tabTo(page, button(page, name))
  await page.keyboard.press('Enter')
}

/** Opens the file dialog of a photo control with the keyboard. */
async function choosePhoto(page: Page, label: string) {
  const chooser = page.waitForEvent('filechooser')
  await tabTo(page, page.getByLabel(label, { exact: true }))
  await page.keyboard.press('Space')
  await (await chooser).setFiles(samplePhoto)
}

async function addPeople(page: Page, names: string[]) {
  const field = page.getByRole('textbox', { name: /name/i }).first()
  await tabTo(page, field)
  for (const name of names) {
    await page.keyboard.type(name)
    await page.keyboard.press('Enter')
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('')
  }
}

async function noSidewaysScroll(page: Page) {
  const [content, view] = await page.evaluate(() => [
    document.documentElement.scrollWidth, document.documentElement.clientWidth
  ])
  expect(content, page.url()).toBeLessThanOrEqual(view!)
}

test('actions clear text input and short windows', async ({ app, page }) => {
  await app.open()
  await button(page, 'Enter the items by hand').click()
  const area = page.getByTestId('bottom-area')
  const action = button(page, 'Check the items')
  await expect(action).toBeEnabled()
  await page.getByLabel('Add a name').focus()
  await expect(area).toHaveCSS('position', 'static')
  await action.focus()
  await expect(area).toHaveCSS('position', 'sticky')
  await expect
    .poll(() =>
      area.evaluate((el) =>
        Math.abs(
          parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) - el.getBoundingClientRect().height
        )
      )
    )
    .toBeLessThan(1)
  const box = (await action.boundingBox())!
  const width = page.viewportSize()!.width
  if (width >= 1024) {
    const paper = (await page.getByTestId('paper').boundingBox())!
    expect(Math.abs(box.x - paper.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(box.width - paper.width)).toBeLessThanOrEqual(1)
  }
  else {
    expect(box.y + box.height).toBeLessThanOrEqual(740)
  }
  await page.setViewportSize({ width: 740, height: 480 })
  await expect(area).toHaveCSS('position', 'static')
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom)).toBe('0px')
  await page.setViewportSize({ width: 740, height: 360 })
  await expect(area).toHaveCSS('position', 'static')
  await noSidewaysScroll(page)
})

test('20 people leave the main button in the window at 1280 × 800', async ({ app, page }) => {
  await page.setViewportSize(DESKTOP)
  await app.open()
  await button(page, 'Enter the items by hand').click()
  await typePeople(page, Array.from({ length: 20 }, (_, i) => `Person ${i + 1}`))
  await expect(page.getByLabel('Name of person 20')).toBeVisible()
  // The area is static while a text field has the focus.
  await page.getByLabel('Add a name').blur()
  await expect(page.getByTestId('bottom-area')).toHaveCSS('position', 'sticky')
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(DESKTOP.height)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  const box = (await button(page, 'Check the items').boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(DESKTOP.height)
})

test('a short page has the main button directly below the content at 1280 × 800', async ({ app, page }) => {
  await page.setViewportSize(DESKTOP)
  await app.open()
  await button(page, 'Enter the items by hand').click()
  await typePeople(page, ['Ana', 'Ben', 'Chloe'])
  await page.getByLabel('Add a name').blur()
  await expect(page.getByTestId('bottom-area')).toHaveCSS('position', 'sticky')
  const paper = (await page.getByTestId('paper').boundingBox())!
  const box = (await button(page, 'Check the items').boundingBox())!
  const link = (await page.getByRole('main').getByRole('link', { name: 'Privacy', exact: true }).boundingBox())!
  for (const gap of [link.y - (paper.y + paper.height), box.y - (link.y + link.height)]) {
    expect(gap).toBeGreaterThanOrEqual(0)
    expect(gap).toBeLessThanOrEqual(40)
  }
  expect(box.y + box.height).toBeLessThan(DESKTOP.height - 80)
})

test('8 people split a bill with the keyboard only', async ({ app, page }) => {
  await page.setViewportSize(PHONE)
  await app.open()
  await expect(heading(page)).not.toBeFocused()

  await choosePhoto(page, 'Choose a photo')
  await expect(page).toHaveURL(/step=photo/)
  await expect(heading(page)).toBeFocused()

  await press(page, 'Use this photo')
  await expect(page).toHaveURL(/step=people/)
  await expect(heading(page)).toBeFocused()
  await addPeople(page, EIGHT)

  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await press(page, 'Check the items')
  await expect(page).toHaveURL(/step=review/)
  await expect(heading(page)).toBeFocused()
  await press(page, 'The items are correct')
  await expect(page).toHaveURL(/step=assign/)
  await expect(heading(page)).toBeFocused()

  const header = (name: string) => page.locator('button[aria-expanded]').filter({ hasText: name })
  const [first, ...others] = sampleReceipt.items.map(item => item.name)
  await expect(header(first!)).toHaveAttribute('aria-expanded', 'true')
  for (const name of others) await expect(header(name)).toHaveAttribute('aria-expanded', 'false')

  const chip = (name: string) =>
    page.getByRole('group', { name: first }).getByRole('button', { name, exact: true })
  await tabTo(page, chip('Ana'))
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await expect(chip('Ben')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(chip('Ana')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip('Ben')).toHaveAttribute('aria-pressed', 'true')

  await press(page, 'Next item')
  await expect(header('Chicken Satay')).toBeFocused()
  await expect(header('Chicken Satay')).toHaveAttribute('aria-expanded', 'true')

  await press(page, '3 left to assign')
  await expect(header('Chicken Satay')).toBeFocused()

  for (const [index, name] of others.entries()) {
    await expect(header(name)).toHaveAttribute('aria-expanded', 'true')
    await press(page, `Everyone for ${name}`)
    if (index < others.length - 1) {
      await press(page, 'Next item')
      await expect(header(others[index + 1]!)).toBeFocused()
    }
  }

  await press(page, 'See who pays what')
  await expect(page).toHaveURL(/step=results/)
  await expect(heading(page)).toBeFocused()
  for (const name of EIGHT) {
    await expect(page.getByTestId('paper').filter({ hasText: name })).toHaveCount(1)
  }
})

async function check(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations
    .filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(node => node.target).join(' | ')}`)
  expect(serious, page.url()).toEqual([])
  await noSidewaysScroll(page)
}

const DARK_CANVAS = 'rgb(23, 21, 18)'

/** Opens each page and runs axe. With `forceDark`, the select on Privacy sets the Dark theme first. */
async function tour(app: AppFixture, page: Page, forceDark = false) {
  app.replyWith({ status: 422 }, {})
  await app.open()
  await check(page)

  await page.getByRole('link', { name: /Privacy/ }).click()
  await expect(page).toHaveURL(/\/privacy/)
  await expect(heading(page)).toBeVisible()
  if (forceDark) {
    await page.getByRole('combobox', { name: 'Color theme' }).selectOption('dark')
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_CANVAS)
  }
  await check(page)
  await button(page, 'Back').click()
  if (forceDark) {
    // The first check of the start page had the light colors.
    await expect(button(page, 'Enter the items by hand')).toBeVisible()
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_CANVAS)
    await check(page)
  }

  await setPhoto(page)
  await check(page)
  await button(page, 'Use this photo').click()
  await expect(page).toHaveURL(/step=people/)
  await expect(button(page, 'Try the same photo again')).toBeVisible()
  await typePeople(page, ['Ana', 'Ben', 'Chloe'])
  await check(page)
  await button(page, 'Try the same photo again').click()
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await expect(button(page, 'Try the same photo again')).toHaveCount(0)
  await check(page)

  await button(page, 'Check the items').click()
  await expect(page).toHaveURL(/step=review/)
  await check(page)
  await button(page, /Nasi Goreng Special/).click()
  const price = page.getByLabel('Price for one')
  await expect(price).toBeVisible()
  await check(page)
  await price.fill('12,345.6.7')
  await expect(price).toHaveAttribute('aria-invalid', 'true')
  await check(page)
  await price.fill('45')
  await button(page, 'The items are correct').click()

  await expect(page).toHaveURL(/step=assign/)
  await check(page)
  await assignAll(page, SAMPLE_SHARES)
  await expect(button(page, 'See who pays what')).toBeVisible()
  await check(page)
  await button(page, 'See who pays what').click()
  await expect(page).toHaveURL(/step=results/)
  await check(page)

  // The browser asks before it leaves a bill that is not shared.
  page.on('dialog', dialog => dialog.accept())
  await page.goto('https://splitbill.wandana.dev/no-such-page')
  await expect(heading(page)).toBeVisible()
  // The error page has no control. The head script gives it the saved theme.
  if (forceDark) await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await check(page)
}

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [360, 1280]) {
    test(`axe finds no serious problem, ${colorScheme}, ${width} px`, async ({ app, page }) => {
      test.slow()
      await page.setViewportSize({ width, height: width === 360 ? 740 : 800 })
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await tour(app, page)
    })
  }
}

test('axe finds no serious problem, forced Dark on a light system, 1280 px', async ({ app, page }) => {
  test.slow()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await tour(app, page, true)
})

test('100 items and 20 people fit on a small phone', async ({ app, page }) => {
  test.slow()
  await page.setViewportSize(PHONE)
  const items = Array.from({ length: 100 }, (_, i) => ({
    name: `Item ${i + 1} with a long name that needs two lines`, quantity: 12, price: 12345.67
  }))
  const large = { items, tax: 1481480.4, total: 16296284.4 }
  const twenty = Array.from({ length: 20 }, (_, i) => `Maximilian-Alexander Person ${i + 1}`)
  app.replyWith({ receipt: large })

  await openPeople(app, page)
  await typePeople(page, twenty)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await noSidewaysScroll(page)
  await button(page, 'Check the items').click()
  await expect(page).toHaveURL(/step=review/)
  await noSidewaysScroll(page)
  await button(page, 'The items are correct').click()
  await expect(page).toHaveURL(/step=assign/)
  await noSidewaysScroll(page)

  const area = page.getByTestId('bottom-area')
  const box = (await area.boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height)
  expect(box.height).toBeLessThanOrEqual(PHONE.height / 2)
  const amounts = page.getByTestId('amounts')
  expect(await amounts.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true)
  await amounts.focus()
  await expect(amounts).toBeFocused()

  await button(page, `Everyone for ${items[0]!.name}`).click()
  await button(page, '99 left to assign').click()
  const second = button(page, /^Item 2 /)
  await expect(second).toBeFocused()
  const header = (await second.boundingBox())!
  expect(header.y + header.height).toBeLessThanOrEqual((await area.boundingBox())!.y)

  for (let i = 1; i < items.length; i++) {
    await button(page, `Everyone for ${items[i]!.name}`).click()
    if (i < items.length - 1) await button(page, 'Next item').click()
  }
  await button(page, 'See who pays what').click()
  await expect(page).toHaveURL(/step=results/)
  // From 5 people, each person has one closed row.
  await expect(page.getByTestId('paper').locator('button[aria-expanded]')).toHaveCount(20)
  await noSidewaysScroll(page)
})

const outline = (target: Locator) =>
  target.evaluate((node) => {
    const style = getComputedStyle(node)
    return style.outlineStyle === 'none' ? 0 : Number.parseFloat(style.outlineWidth)
  })

/**
 * Forced colors removes a box-shadow ring, so the focus needs an outline. The
 * outline must not show at rest, because this mode also paints a transparent one.
 */
async function hasFocusOutline(page: Page, control: Locator, painted = control) {
  expect(await outline(painted), 'no outline at rest').toBe(0)
  await tabTo(page, control)
  expect(await outline(painted), 'outline with the focus').toBeGreaterThanOrEqual(2)
}

test('the plus button has the name "Add" and adds a name', async ({ app, page }) => {
  await openPeople(app, page)
  const add = button(page, 'Add')
  await expect(add).toHaveAttribute('type', 'submit')
  await expect(add).toHaveText('')
  await expect(add.locator('svg')).toBeVisible()
  const box = (await add.boundingBox())!
  expect(box.width).toBeCloseTo(44, 0)
  expect(box.height).toBeCloseTo(44, 0)
  // The edge of the button is a real border.
  await expect(add).toHaveCSS('border-top-width', '1px')
  await expect(add).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')

  const field = page.getByLabel('Add a name')
  await field.fill('Ana')
  await add.click()
  await expect(page.getByLabel('Name of person 1')).toHaveValue('Ana')
  await expect(field).toBeFocused()
  await field.fill('Ben')
  await field.press('Enter')
  await expect(page.getByLabel('Name of person 2')).toHaveValue('Ben')
})

test.describe('forced colors show the focus', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  })

  test('on the start page and the privacy page', async ({ app, page }) => {
    await app.open()
    await hasFocusOutline(page, page.getByRole('combobox', { name: 'Currency' }))
    await hasFocusOutline(
      page,
      page.getByLabel('Choose a photo', { exact: true }),
      page.locator('label', { hasText: 'Choose a photo' })
    )
    await app.open('/privacy')
    await hasFocusOutline(page, page.getByRole('switch'))
    const theme = page.getByRole('combobox', { name: 'Color theme' })
    await expect(theme).toBeEnabled()
    await hasFocusOutline(page, theme)
  })

  test('on a button, an input, a toggle, and an item header', async ({ app, page }) => {
    // A large window has no item header to open.
    await page.setViewportSize(PHONE)
    await openPeople(app, page)
    await hasFocusOutline(page, page.getByLabel('Add a name'))
    await hasFocusOutline(page, button(page, 'Add'))
    await typePeople(page, ['Ana', 'Ben', 'Chloe', 'Dewi', 'Eko'])
    await expect(page.getByRole('progressbar')).toHaveCount(0)
    await hasFocusOutline(page, button(page, 'Check the items'))
    await button(page, 'Check the items').click()
    await button(page, 'The items are correct').click()
    await expect(page).toHaveURL(/step=assign/)
    const chip = page
      .getByRole('group', { name: 'Nasi Goreng Special' })
      .getByRole('button', { name: 'Ana', exact: true })
    await hasFocusOutline(page, chip)
    await hasFocusOutline(page, button(page, /^Chicken Satay/))
  })

  test('on the total and on the text to copy', async ({ app, page }) => {
    app.replyWith({ receipt: { ...sampleReceipt, total: 250 } })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: undefined })
      Object.defineProperty(navigator, 'clipboard', { value: undefined })
    })
    await openReview(app, page, ['Ana', 'Ben', 'Chloe'])
    await press(page, /^Add .* to tax and service$/)
    const result = page.getByTestId('paper').getByText('Same as the total on the receipt.').locator('..')
    await expect(result).toBeFocused()
    expect(await outline(result)).toBeGreaterThanOrEqual(2)

    await button(page, 'The items are correct').click()
    await assignAll(page, SAMPLE_SHARES)
    await button(page, 'See who pays what').click()
    await press(page, 'Copy the text')
    const field = page.getByLabel('Copy this text')
    await expect(field).toBeFocused()
    expect(await outline(field)).toBeGreaterThanOrEqual(2)
  })
})

/** Records each new text of the live region. A screen reader reads only a new text. */
async function listen(page: Page) {
  await page.getByRole('status').filter({ hasNot: page.locator('*') }).last().evaluate((node) => {
    const heard: string[] = []
    Object.assign(window, { heard })
    new MutationObserver(() => {
      if (node.textContent) heard.push(node.textContent)
    }).observe(node, { childList: true, characterData: true, subtree: true })
  })
}
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: string[] }).heard)

test('a second tap on "Check the items" says again what is missing', async ({ app, page }) => {
  app.replyWith({ delayMs: 20_000 })
  await openPeople(app, page)
  await typePeople(page, ['Ana'])
  await listen(page)
  const text = 'The receipt is not ready. Wait, or enter the items by hand.'
  await button(page, 'Check the items').click()
  await expect.poll(() => heard(page)).toEqual([text])
  await button(page, 'Check the items').click()
  await expect.poll(() => heard(page)).toEqual([text, text])
})

test('a second tap on "The items are correct" says again what is missing', async ({ app, page }) => {
  await openReview(app, page, ['Ana'])
  for (const { name } of sampleReceipt.items) {
    await button(page, new RegExp(name)).click()
    await button(page, `Delete ${name}`).click()
  }
  await listen(page)
  const text = 'Add one item with a price above 0.'
  await button(page, 'The items are correct').click()
  await expect.poll(() => heard(page)).toEqual([text])
  await button(page, 'The items are correct').click()
  await expect.poll(() => heard(page)).toEqual([text, text])
})
