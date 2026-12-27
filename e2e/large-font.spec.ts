import { NO_ANSWER } from './consent-state'
import { test, expect } from './fixtures'
import { openAssign, openResults } from './walk'

// 64rem is 1,280 px with this font size, so a window of 1,100 px gets the phone layout.
// Only the flag changes the rem of a media query. A font size on <html> does not.
test.use({
  viewport: { width: 1100, height: 800 },
  launchOptions: { args: ['--blink-settings=defaultFontSize=20'] }
})

test('Assign shows no photo at full width above the items', async ({ app, page }) => {
  await openAssign(app, page, ['Ana', 'Ben', 'Chloe'])
  expect(await page.evaluate(() => matchMedia('(min-width: 64rem)').matches)).toBe(false)
  await expect(page.getByRole('img', { name: 'Your photo of the receipt' })).toHaveCount(0)
  // The one paper holds the items. The totals are in the bottom area.
  await expect(page.getByTestId('paper')).toHaveCount(1)
  await expect(page.getByTestId('bottom-area').getByTestId('amounts')).toHaveCount(1)
})

test('Results keeps the scroll padding for the bottom area', async ({ app, page }) => {
  await openResults(app, page)
  const area = page.getByTestId('bottom-area')
  await expect(area).toHaveCSS('position', 'sticky')
  const height = await area.evaluate((el) => el.getBoundingClientRect().height)
  const padding = await page.evaluate(() =>
    Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom)
  )
  expect(height).toBeGreaterThan(0)
  expect(Math.abs(padding - height)).toBeLessThanOrEqual(1)
})

test.describe('before an answer', () => {
  test.use({ storageState: NO_ANSWER })

  test('the consent bar needs a higher window with a large font', async ({ app, page }) => {
    // 40rem is 800 px here, and 30rem is 600 px.
    const bar = page.locator('section', { hasText: 'Can SplitBill count your visit and clicks?' })
    await app.open()
    await expect(bar).toHaveCSS('position', 'sticky')
    await openResults(app, page)
    await expect(bar).toHaveCSS('position', 'static')
    await expect(page.getByTestId('bottom-area')).toHaveCSS('position', 'sticky')
  })
})
