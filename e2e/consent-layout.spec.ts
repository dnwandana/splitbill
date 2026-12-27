import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { box } from './frame'
import { NO_ANSWER } from './consent-state'
import { addPeople, assignAll, choosePhoto, openAssign, openResults, SAMPLE_SHARES } from './walk'

const BAR = 112
const TWENTY = Array.from({ length: 20 }, (_, i) => `Person ${i + 1}`)

const setBar = (page: Page, height: number) =>
  page.evaluate((px) => document.documentElement.style.setProperty('--consent-h', `${px}px`), height)
const padding = (page: Page) =>
  page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom))
const areaOf = (page: Page) => page.getByTestId('bottom-area')
const areaEnd = async (page: Page) => {
  const area = await box(areaOf(page))
  return area.y + area.height
}

/** Opens People of a manual bill, with 20 names and no focus in a text field. */
async function openLongPeople(page: Page) {
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await addPeople(page, TWENTY)
  await page.getByLabel('Add a name').blur()
  await expect(areaOf(page)).toHaveCSS('position', 'sticky')
  await page.evaluate(() => window.scrollTo(0, 0))
}

for (const viewport of [{ width: 360, height: 740 }, { width: 1280, height: 800 }]) {
  test.describe(`at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport })

    test('the bottom area and the scroll padding make room for the bar', async ({ app, page }) => {
      await app.open()
      await openLongPeople(page)
      await expect.poll(() => areaEnd(page)).toBeCloseTo(viewport.height, 0)
      await setBar(page, BAR)
      await expect.poll(() => areaEnd(page)).toBeCloseTo(viewport.height - BAR, 0)
      const { height } = await box(areaOf(page))
      await expect.poll(() => padding(page)).toBeCloseTo(height + BAR, 0)
      await setBar(page, 0)
      await expect.poll(() => areaEnd(page)).toBeCloseTo(viewport.height, 0)
      await expect.poll(() => padding(page)).toBeCloseTo(height, 0)
    })

    test('while the visitor types, the scroll padding is 0', async ({ app, page }) => {
      await app.open()
      await openLongPeople(page)
      await setBar(page, BAR)
      await page.getByLabel('Add a name').focus()
      await expect(areaOf(page)).toHaveCSS('position', 'static')
      await expect.poll(() => padding(page)).toBe(0)
    })

    test('a new step does not keep the typing state of the old step', async ({ app, page }) => {
      await app.open()
      await openLongPeople(page)
      await page.getByRole('button', { name: 'Check the items' }).click()
      await page.getByLabel('Name', { exact: true }).focus()
      await expect(areaOf(page)).toHaveCSS('position', 'static')
      await page.goBack()
      await expect(page).toHaveURL(/step=people/)
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
      await expect(areaOf(page)).toHaveCSS('position', 'sticky')
      await page.getByLabel('Add a name').focus()
      await expect(areaOf(page)).toHaveCSS('position', 'static')
    })
  })
}

test.describe('on desktop at 1280 × 800', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('20 people: the live totals of Assign end above the bottom area', async ({ app, page }) => {
    // Ten items make the page longer than the window.
    const items = Array.from({ length: 10 }, (_, i) => ({ name: `Dish ${i}`, quantity: 1, price: 10 }))
    app.replyWith({ receipt: { items, tax: 0, total: 100 } })
    await openAssign(app, page, TWENTY)
    await setBar(page, BAR)
    const totals = page.getByTestId('paper').last().locator('..')
    // 800 px minus 7rem and the bar.
    await expect(totals).toHaveCSS('max-height', '576px')
    expect(await totals.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
    await page.evaluate(() => window.scrollTo(0, 400))
    await expect.poll(async () => (await box(totals)).y).toBeCloseTo(18, 0)
    const end = await box(totals)
    expect(end.y + end.height).toBeLessThanOrEqual((await box(areaOf(page))).y)
  })

  test('the summary of Results keeps its place, and the scroll padding is the bar', async ({ app, page }) => {
    await openResults(app, page)
    const before = await box(areaOf(page))
    await setBar(page, BAR)
    await expect(areaOf(page)).toHaveCSS('top', '18px')
    await expect.poll(() => padding(page)).toBe(BAR)
    expect(await box(areaOf(page))).toEqual(before)
  })
})

test.describe('the real bar', () => {
  test.use({ storageState: NO_ANSWER, viewport: { width: 360, height: 740 } })

  // An open dialog hides the page from the roles, so this locator uses the element.
  const bar = (page: Page) =>
    page.locator('section', { hasText: 'Can SplitBill count your visit and clicks?' })
  const area = (page: Page) => page.getByTestId('bottom-area')
  const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
  const barHeight = (page: Page) =>
    page.evaluate(() => document.documentElement.style.getPropertyValue('--consent-h'))
  const bottom = async (target: Parameters<typeof box>[0]) => {
    const { y, height } = await box(target)
    return y + height
  }

  /** Checks that the bar is at the window bottom, and that it publishes its height. */
  async function expectSticky(page: Page) {
    const window = page.viewportSize()!
    await expect(bar(page)).toHaveCSS('position', 'sticky')
    await expect.poll(async () => Math.abs((await bottom(bar(page))) - window.height)).toBeLessThanOrEqual(1)
    const { height } = await box(bar(page))
    expect(height).toBeGreaterThan(0)
    await expect.poll(async () => Math.abs(Number.parseFloat(await barHeight(page)) - height)).toBeLessThanOrEqual(1)
  }

  async function expectStatic(page: Page) {
    await expect(bar(page)).toHaveCSS('position', 'static')
    await expect.poll(() => barHeight(page)).toBe('0px')
  }

  /** Scrolls to the end of the page. The bar must cover no part of the page there. */
  async function expectEndIsFree(page: Page) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect
      .poll(async () => (await bottom(page.locator('main'))) - (await box(bar(page))).y)
      .toBeLessThanOrEqual(1)
    await page.evaluate(() => window.scrollTo(0, 0))
  }

  /** Checks one step at the top and at the end of the page. */
  async function expectStep(page: Page, step: string) {
    await expect(page).toHaveURL(new RegExp(`step=${step}`))
    await expectSticky(page)
    await expect(area(page)).toHaveCSS('position', 'sticky')
    await expect
      .poll(async () => (await bottom(area(page))) - (await box(bar(page))).y, step)
      .toBeLessThanOrEqual(1)
    await expectEndIsFree(page)
  }

  test('no ancestor of the bar stops the sticky position', async ({ page, app }) => {
    await app.open()
    await expect(bar(page)).toBeVisible()
    const facts = await bar(page).evaluate((node) => {
      const overflow: string[] = []
      for (let host = node.parentElement; host; host = host.parentElement) {
        const style = getComputedStyle(host)
        overflow.push(style.overflowX, style.overflowY)
      }
      const root = node.parentElement!
      return {
        overflow: [...new Set(overflow)],
        parent: root.id,
        isAsHighAsContent: root.getBoundingClientRect().height >= root.scrollHeight - 1
      }
    })
    expect(facts).toEqual({ overflow: ['visible'], parent: '__nuxt', isAsHighAsContent: true })
  })

  test('the bar covers no control of Start and no bottom area of a step', async ({ page, app }) => {
    await app.open()
    await expectSticky(page)
    const top = (await box(bar(page))).y
    for (const control of [
      page.locator('label', { hasText: 'Take a photo' }),
      page.locator('label', { hasText: 'Choose a photo' }),
      page.getByRole('button', { name: 'Enter the items by hand' })
    ]) {
      expect(await bottom(control)).toBeLessThanOrEqual(top)
    }
    await expectEndIsFree(page)

    await choosePhoto(page)
    await expectStep(page, 'photo')
    await click(page, 'Use this photo')
    await addPeople(page, ['Ana', 'Ben', 'Chloe'])
    await page.getByLabel('Add a name').blur()
    await expect(page.getByRole('progressbar')).toHaveCount(0)
    await expectStep(page, 'people')
    await click(page, 'Check the items')
    await expectStep(page, 'review')
    await click(page, 'The items are correct')
    await expectStep(page, 'assign')
    await assignAll(page, SAMPLE_SHARES)
    await click(page, 'See who pays what')
    await expectStep(page, 'results')
  })

  test('Start and Privacy get the scroll padding, and an answer removes it', async ({ page, app }) => {
    const padding = () =>
      page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0)
    for (const path of ['/', '/privacy']) {
      await app.open(path)
      await expectSticky(page)
      const { height } = await box(bar(page))
      await expect.poll(async () => Math.abs((await padding()) - height)).toBeLessThanOrEqual(1)
      await expectEndIsFree(page)
    }
    await bar(page).getByRole('button', { name: 'No', exact: true }).click()
    await expect(bar(page)).toHaveCount(0)
    await expect.poll(() => barHeight(page)).toBe('')
    expect(await padding()).toBe(0)
  })

  test('the bar scrolls with the page in a low window', async ({ page, app }) => {
    await app.open()
    await page.setViewportSize({ width: 360, height: 480 })
    await expectStatic(page)
    await page.setViewportSize({ width: 360, height: 481 })
    await expectSticky(page)

    await click(page, 'Enter the items by hand')
    await expect(page).toHaveURL(/step=people/)
    await expectStatic(page)
    await page.setViewportSize({ width: 360, height: 640 })
    await expectStatic(page)
    await page.setViewportSize({ width: 360, height: 641 })
    await expectSticky(page)
  })

  test('the bar scrolls with the page while the visitor types', async ({ page, app }) => {
    await app.open()
    await click(page, 'Enter the items by hand')
    await expectSticky(page)
    const field = page.getByLabel('Add a name')
    await field.focus()
    await expectStatic(page)
    await field.blur()
    await expectSticky(page)
  })

  test('a turn of the phone leaves no empty band', async ({ page, app }) => {
    await app.open()
    await click(page, 'Enter the items by hand')
    await expectSticky(page)

    // 600 px: the bar scrolls, and the bottom area goes down to the window bottom.
    await page.setViewportSize({ width: 360, height: 600 })
    await expectStatic(page)
    await expect(area(page)).toHaveCSS('position', 'sticky')
    await expect.poll(async () => Math.abs((await bottom(area(page))) - 600)).toBeLessThanOrEqual(1)

    // 360 px: both scroll. The area ends the page, and the bar comes directly after it.
    await page.setViewportSize({ width: 740, height: 360 })
    await expectStatic(page)
    await expect(area(page)).toHaveCSS('position', 'static')
    expect(Math.abs((await box(bar(page))).y - (await bottom(area(page))))).toBeLessThanOrEqual(1)

    await page.setViewportSize({ width: 360, height: 740 })
    await expectSticky(page)
  })

  test('the bar stays below an open dialog, and a click on it does nothing', async ({ page, app }) => {
    await app.open()
    await choosePhoto(page)
    await expectSticky(page)
    const yes = await box(bar(page).getByRole('button', { name: 'Yes', exact: true }))
    const x = yes.x + yes.width / 2
    const y = yes.y + yes.height / 2

    await click(page, 'Enlarge photo')
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(bar(page)).toHaveCSS('z-index', '20')
    await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCSS('z-index', '50')
    expect(
      await bar(page).evaluate((node, [x, y]) => node.contains(document.elementFromPoint(x, y)), [x, y] as const)
    ).toBe(false)
    await page.mouse.click(x, y)
    await expect(bar(page)).toHaveCount(1)
    expect(await page.evaluate(() => localStorage.length)).toBe(0)

    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expectSticky(page)
    expect(app.umami).toEqual([])
  })

  test('with 20 people at 1280 × 800, the bottom area does not cover the live totals', async ({ page, app }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await openAssign(app, page, Array.from({ length: 20 }, (_, i) => `Person ${i + 1}`))
    await expectSticky(page)
    // The scroll box of the totals is the parent of their paper.
    const totals = page.getByTestId('paper').last().locator('xpath=..')
    await expect(totals.getByTestId('amounts')).toHaveCount(1)
    // The totals reach their sticky place at the top of the window.
    await page.evaluate(() => window.scrollTo(0, 400))
    await expect.poll(async () => Math.abs((await box(totals)).y - 18)).toBeLessThanOrEqual(1)
    expect(await bottom(totals)).toBeLessThanOrEqual((await box(area(page))).y + 1)
    expect(await bottom(area(page))).toBeLessThanOrEqual((await box(bar(page))).y + 1)

    await totals.evaluate((node) => node.scrollTo(0, node.scrollHeight))
    const last = totals.getByRole('listitem').last()
    await expect(last).toContainText('Person 20')
    expect(await bottom(last)).toBeLessThanOrEqual((await box(area(page))).y + 1)
  })

  test('no page scrolls sideways with the bar', async ({ page, app }) => {
    async function expectFits(name: string) {
      for (const [width, height] of [[360, 740], [740, 360], [768, 1024], [1023, 800], [1024, 800], [1280, 800]] as const) {
        await page.setViewportSize({ width, height })
        await expect(bar(page)).toBeVisible()
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `${name} at ${width} px`
        ).toBe(true)
      }
    }
    await app.open('/privacy')
    await expectFits('Privacy')
    await app.open()
    await expectFits('Start')
    await choosePhoto(page)
    await expectFits('Photo')
    await click(page, 'Use this photo')
    await addPeople(page, ['Ana', 'Ben', 'Chloe'])
    await expectFits('People')
    await expect(page.getByRole('progressbar')).toHaveCount(0)
    await click(page, 'Check the items')
    await expect(page).toHaveURL(/step=review/)
    await expectFits('Review')
    await click(page, 'The items are correct')
    await expect(page).toHaveURL(/step=assign/)
    await expectFits('Assign')
    await assignAll(page, SAMPLE_SHARES)
    await click(page, 'See who pays what')
    await expect(page).toHaveURL(/step=results/)
    await expectFits('Results')
  })
})
