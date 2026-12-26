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
