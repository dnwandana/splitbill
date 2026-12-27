import type { Page } from '@playwright/test'
import { test, expect, sampleReceipt } from './fixtures'
import { openResults } from './walk'

test.use({ viewport: { width: 360, height: 740 } })

test('3 people: open papers with lines that add up', async ({ app, page }) => {
  await openResults(app, page)
  const papers = page.getByTestId('paper')
  await expect(papers).toHaveCount(3)
  const ana = papers.filter({ has: page.getByRole('heading', { name: 'Ana', exact: true }) })
  await expect(ana).toContainText('$62.70')
  const lines = ana.getByRole('listitem')
  await expect(lines).toHaveCount(3)
  await expect(lines.nth(0)).toHaveText(/Nasi Goreng Special\s*1\/2\s*\$45\.00/)
  await expect(lines.nth(1)).toHaveText(/Iced Lemon Tea\s*1\/3\s*\$12\.00/)
  await expect(lines.nth(2)).toHaveText(/Tax and service\s*\$5\.70/)
  await expect(papers.nth(1)).toContainText('$104.50')
  await expect(papers.nth(1).getByRole('listitem').nth(1)).toHaveText(/Chicken Satay\s*\$38\.00/)
  await expect(papers.nth(2)).toContainText('$39.60')
  await expect(page.locator('main [data-person]')).toHaveCount(0)
  await expect(page.getByText('Bill Settled!')).toHaveCount(0)
})

test('5 people: closed rows, and a tap opens the items', async ({ app, page }) => {
  const names = ['Ana', 'Ben', 'Chloe', 'Dewi', 'Eko']
  await openResults(app, page, names, {
    'Nasi Goreng Special': ['Ana', 'Ben', 'Dewi'],
    'Chicken Satay': ['Ben'],
    'Iced Lemon Tea': names,
    'Fried Tofu': ['Eko', 'Chloe', 'Ana']
  })
  const rows = page.locator('main button[aria-expanded]')
  await expect(rows).toHaveCount(5)
  await expect(page.locator('main button[aria-expanded="true"]')).toHaveCount(0)
  const texts = await rows.allTextContents()
  const cents = texts.map(t => Math.round(Number(t.match(/\$([\d.]+)/)![1]) * 100))
  expect(cents.reduce((a, b) => a + b, 0)).toBe(20680)
  await rows.nth(0).click()
  await rows.nth(4).click()
  await expect(page.getByText('Chicken Satay')).toHaveCount(0)
  await expect(page.getByText('Iced Lemon Tea')).toHaveCount(2)
  await expect(page.getByText('1/5')).toHaveCount(2)
})

test('no tax line with a tax of 0, and a person with no items', async ({ app, page }) => {
  app.replyWith({ receipt: { ...sampleReceipt, tax: 0, total: 188 } })
  await openResults(app, page, ['Ana', 'Ben'], {
    'Nasi Goreng Special': ['Ana'],
    'Chicken Satay': ['Ana'],
    'Iced Lemon Tea': ['Ana'],
    'Fried Tofu': ['Ana']
  })
  await expect(page.getByText('Tax and service')).toHaveCount(0)
  await expect(page.getByTestId('paper').nth(0)).toContainText('$188.00')
  await expect(page.getByTestId('paper').nth(1)).toContainText('No items')
  await expect(page.getByTestId('paper').nth(1)).toContainText('$0.00')
})

/** Checks the frame of Results at 1280 px. The gutters are 18 px, the gap is 24 px, the summary is 300 px. */
async function checkDesktopFrame(page: Page) {
  const view = await page.evaluate(() => document.documentElement.clientWidth)
  const left = (view - 1180) / 2 + 18
  const right = view - left
  const listRight = right - 300 - 24

  const back = (await page.getByRole('button', { name: 'Back' }).boundingBox())!
  expect(back.x).toBeGreaterThanOrEqual(left - 17)
  expect(back.x).toBeLessThanOrEqual(left + 1)
  const step = (await page.getByText('Step 5 of 5', { exact: true }).boundingBox())!
  expect(Math.abs(step.x + step.width - right)).toBeLessThanOrEqual(1)

  const title = page.getByRole('heading', { level: 1, name: 'Who pays what' })
  const [box, text] = await title.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const inner = range.getBoundingClientRect()
    const outer = el.getBoundingClientRect()
    return [{ x: outer.x, width: outer.width }, { x: inner.x, width: inner.width }] as const
  })
  expect(Math.abs(box.width - text.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(box.x + box.width / 2 - view / 2)).toBeLessThanOrEqual(1)

  const papers = await page.getByTestId('paper').all()
  expect(papers.length).toBeGreaterThan(0)
  for (const paper of papers) {
    const edge = (await paper.boundingBox())!
    expect(edge.x).toBeGreaterThanOrEqual(left - 1)
    expect(edge.x + edge.width).toBeLessThanOrEqual(listRight + 1)
  }

  const area = page.getByTestId('bottom-area')
  await expect(area).toHaveCSS('position', 'sticky')
  await expect(area).toHaveCSS('top', '18px')
  await expect(area).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const aside = (await area.boundingBox())!
  expect(Math.abs(aside.x - (right - 300))).toBeLessThanOrEqual(1)
  expect(Math.abs(aside.width - 300)).toBeLessThanOrEqual(1)
  const first = (await page.getByTestId('paper').first().boundingBox())!
  expect(Math.abs(aside.y - first.y)).toBeLessThanOrEqual(24)
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom))
    .toBe('0px')
}

test('at 1280 px, 3 people: the summary is a sticky column at the right', async ({ app, page }) => {
  // The low window makes the page longer than the window.
  await page.setViewportSize({ width: 1280, height: 520 })
  await openResults(app, page)
  await expect(page.getByTestId('paper')).toHaveCount(3)
  await checkDesktopFrame(page)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await expect
    .poll(async () => Math.abs((await page.getByTestId('bottom-area').boundingBox())!.y - 18))
    .toBeLessThanOrEqual(1)
})

test('at 1280 px, 5 people: the one paper stays in the list column', async ({ app, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const names = ['Ana', 'Ben', 'Chloe', 'Dewi', 'Eko']
  await openResults(app, page, names, {
    'Nasi Goreng Special': ['Ana', 'Ben', 'Dewi'],
    'Chicken Satay': ['Ben'],
    'Iced Lemon Tea': names,
    'Fried Tofu': ['Eko', 'Chloe', 'Ana']
  })
  await expect(page.getByTestId('paper')).toHaveCount(1)
  await expect(page.locator('main button[aria-expanded]')).toHaveCount(5)
  await checkDesktopFrame(page)
})
