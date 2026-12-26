import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { box, frameEdges } from './frame'
import { addPeople, assignAll, assignItem, openAssign, SAMPLE_SHARES } from './walk'

const FIVE = ['Ana', 'Ben', 'Chloe', 'Dewi', 'Eko']

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('5 people: one item is open, and "Next item" moves on', async ({ app, page }) => {
    await openAssign(app, page, FIVE)
    const header = (name: string) => page.locator('button[aria-expanded]').filter({ hasText: name })
    await expect(page.locator('button[aria-expanded="true"]')).toHaveCount(1)
    await expect(header('Nasi Goreng Special')).toHaveAttribute('aria-expanded', 'true')
    await expect(header('Fried Tofu')).toContainText('Nobody yet. Tap to assign')

    await assignItem(page, 'Chicken Satay', ['Ben'])
    await header('Nasi Goreng Special').click()
    await expect(header('Chicken Satay')).toContainText('Ben')
    await assignItem(page, 'Nasi Goreng Special', ['Ana', 'Ben', 'Dewi'])
    await page.getByRole('button', { name: 'Next item' }).click()
    await expect(header('Iced Lemon Tea')).toHaveAttribute('aria-expanded', 'true')
    await expect(header('Iced Lemon Tea')).toBeFocused()
    await expect(header('Nasi Goreng Special')).toContainText('3 people')
    await expect(header('Nasi Goreng Special')).toContainText('$30.00 each')

    await page.getByRole('button', { name: 'Everyone for Iced Lemon Tea' }).click()
    await header('Nasi Goreng Special').click()
    await expect(header('Iced Lemon Tea')).toContainText('Everyone')
    await page.getByRole('button', { name: '1 left to assign' }).click()
    await expect(header('Fried Tofu')).toHaveAttribute('aria-expanded', 'true')
    await expect(header('Fried Tofu')).toBeFocused()
    await expect(page.getByRole('button', { name: 'Next item' })).toHaveCount(0)
  })

  test('the amounts are live, and scroll sideways from 5 people', async ({ app, page }) => {
    await openAssign(app, page, FIVE)
    await assignAll(page, SAMPLE_SHARES)
    const amounts = page.getByTestId('amounts')
    for (const text of ['$62.70', '$104.50', '$39.60', '$0.00']) await expect(amounts).toContainText(text)
    await expect(amounts).toHaveAttribute('tabindex', '0')
    await expect(amounts).toHaveAccessibleName('Amount of each person')
    expect(await amounts.evaluate(e => e.scrollWidth > e.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })

  test('4 people: all items are open', async ({ app, page }) => {
    await openAssign(app, page, FIVE.slice(0, 4))
    await expect(page.locator('button[aria-expanded]')).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'Fried Tofu' })).toBeVisible()
    await expect(page.getByTestId('amounts')).not.toHaveAttribute('tabindex', '0')
  })
})

test('from 1,024 px, all items are open in three columns', async ({ app, page }) => {
  await page.setViewportSize({ width: 1024, height: 800 })
  await openAssign(app, page, FIVE)
  await expect(page.locator('main button[aria-expanded]')).toHaveCount(0)
  const left = async (l: ReturnType<typeof page.getByTestId>) => (await l.boundingBox())!.x
  const photo = await left(page.getByRole('img', { name: 'Your photo of the receipt' }))
  const items = await left(page.getByRole('group', { name: 'Fried Tofu' }))
  const amounts = await left(page.getByTestId('amounts'))
  expect(photo).toBeLessThan(items)
  expect(items).toBeLessThan(amounts)
  await expect(page.getByTestId('amounts')).toHaveCount(1)
})

test('rounded thirds have no single price', async ({ app, page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  app.replyWith({ receipt: { items: [{ name: 'Tea', quantity: 1, price: 10 }], tax: 0, total: 10 } })
  await openAssign(app, page, FIVE)
  await assignItem(page, 'Tea', FIVE.slice(0, 3))
  const paper = page.getByTestId('paper')
  await expect(paper).toContainText(/3 people[\s\S]*Split equally/)
  await expect(paper).not.toContainText('each')
  const amounts = page.getByTestId('amounts')
  await expect(amounts).toContainText('$3.34')
  await expect(amounts.getByText('$3.33', { exact: true })).toHaveCount(2)
  const header = page.getByRole('button', { name: /^Tea/ })
  await header.click()
  await expect(header).toHaveAttribute('aria-expanded', 'false')
  await expect(header).toContainText('3 people')
  await expect(header).toContainText('Split equally')
  await expect(header).not.toContainText('each')
})

test('resize keeps the later open equal-weight editor', async ({ app, page }) => {
  await page.setViewportSize({ width: 1024, height: 800 })
  await openAssign(app, page, FIVE)
  await assignItem(page, 'Chicken Satay', ['Ana', 'Ben'])
  await page.getByRole('button', { name: 'Not equal for Chicken Satay' }).click()
  const more = page.getByRole('button', { name: 'One share more for Ben' })
  await more.focus()
  for (const width of [1023, 1024, 1023]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(page.locator('main button[aria-expanded="true"]')).toHaveCount(width < 1024 ? 1 : 0)
    await expect(more).toBeFocused()
    await expect(page.getByRole('button', { name: 'Split Chicken Satay equally' })).toBeVisible()
  }
  await more.press('Enter')
  await expect(page.getByRole('group', { name: 'Ben, 2 shares' })).toBeVisible()
})

test('200 dishes and 20 diners keep live totals', async ({ app, page }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1280, height: 800 })
  const items = Array.from({ length: 200 }, (_, i) => ({ name: 'Plate ' + i, price: 10, quantity: 1 }))
  app.replyWith({ receipt: { items, tax: 0, total: 2000 } })
  await openAssign(
    app,
    page,
    Array.from({ length: 20 }, (_, i) => 'Diner ' + i)
  )
  const last = page.getByRole('group', { name: 'Plate 199', exact: true })
  await expect(last.getByRole('button')).toHaveCount(20)
  await expect(page.getByRole('button', { name: 'Diner 19', exact: true })).toHaveCount(200)
  const chip = last.getByRole('button', { name: 'Diner 19', exact: true })
  await chip.click()
  const totals = page.getByTestId('amounts')
  await expect(totals.getByRole('listitem').last()).toContainText('$10.00')
  await expect(totals).toBeInViewport()
  await chip.click()
  await expect(totals.getByRole('listitem').last()).toContainText('$0.00')
  await expect(page.getByRole('button', { name: '200 left to assign' })).toBeVisible()
})

test('six manual totals share one paper', async ({ app, page }) => {
  await app.open()
  const names = ['Ana', 'Ben', 'Dewi', 'Raka', 'Maya', 'Rizky']
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Enter the items by hand')
  await addPeople(page, names)
  await click('Check the items')
  for (const [name, price] of [
    ['Rice', '90'],
    ['Satay', '38'],
    ['Tea', '24']
  ] as const) {
    if (name !== 'Rice') await click('Add a line')
    await page.getByLabel('Name', { exact: true }).fill(name)
    await page.getByLabel('Price for one').fill(price)
    await click('Done')
  }
  await click('The items are correct')
  await assignAll(page, { Rice: names.slice(0, 3), Satay: ['Ben', 'Raka'], Tea: names })
  await click('See who pays what')
  await expect(page).toHaveURL(/step=results/)
  const paper = page.getByTestId('paper')
  await expect(paper).toHaveCount(1)
  const rows = paper.getByRole('button', { expanded: false })
  await expect(rows).toHaveCount(6)
  for (const [i, n] of [34, 53, 34, 23, 4, 4].entries()) {
    await expect(rows.nth(i)).toContainText(names[i]!)
    await expect(rows.nth(i)).toContainText('$' + n + '.00')
  }
  await rows.nth(1).click()
  await expect(paper.getByRole('button', { expanded: true })).toHaveCount(1)
  await rows.first().click()
  await expect(paper.getByRole('button', { expanded: true })).toHaveCount(2)
  for (const name of ['Ana', 'Ben'])
    await expect(page.getByRole('button', { name: 'Send to ' + name })).toBeVisible()
  await expect(page.getByText('$152.00', { exact: true })).toBeVisible()
  await expect(page.getByText('6 people', { exact: true })).toBeVisible()
})

test('resize keeps focus outside dishes and large totals fit the phone', async ({ app, page }) => {
  await page.setViewportSize({ width: 1024, height: 740 })
  app.replyWith({ receipt: {
    items: [{ name: 'Rice', price: 1_000_000_000, quantity: 10_000 }],
    tax: 0,
    total: 0
  } })
  await openAssign(app, page, FIVE)
  await assignItem(page, 'Rice', ['Ana'])
  const submit = page.getByRole('button', { name: 'See who pays what' })
  await submit.focus()
  await page.setViewportSize({ width: 360, height: 740 })
  await expect(page.locator('main button[aria-expanded="true"]')).toHaveCount(1)
  await expect(submit).toBeFocused()
  await submit.click()
  const person = page.getByRole('button', { name: /^Ana/ })
  await person.click()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  expect(await person.evaluate(button => button.scrollWidth <= button.clientWidth)).toBe(true)
})

const near = (actual: number, expected: number) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1)

/** Checks the items, the totals, and the button. Returns the box of the items paper. */
async function expectItemsAndTotals(page: Page, button: string) {
  const edges = await frameEdges(page)
  const papers = page.getByTestId('paper')
  await expect(papers).toHaveCount(2)
  await expect(papers.last().getByTestId('amounts')).toHaveCount(1)
  const items = await box(papers.first())
  const totals = await box(papers.last())
  near(totals.x - (items.x + items.width), 24)
  near(totals.width, 300)
  near(totals.x + totals.width, edges.right)
  // The top row spans the frame, and the title is in the center.
  const step = await box(page.getByText(/^\s*Step \d of \d\s*$/))
  near(step.x + step.width, edges.right)
  const back = await box(page.getByRole('button', { name: 'Back' }))
  expect(back.x).toBeGreaterThanOrEqual(edges.left - 17)
  expect(back.x).toBeLessThanOrEqual(edges.left + 1)
  const title = await box(page.getByRole('heading', { level: 1 }))
  near(title.x + title.width / 2, edges.center)
  expect(title.width).toBeLessThan(600)
  // No paper is wider than its column.
  for (const paper of [papers.first(), papers.last()]) {
    const isInColumn = await paper.evaluate((el) => {
      const own = el.getBoundingClientRect()
      const column = el.parentElement!.getBoundingClientRect()
      return own.left >= column.left - 0.5 && own.right <= column.right + 0.5
    })
    expect(isInColumn).toBe(true)
  }
  // The button is in the bottom area below the content, at the right, 300 px wide.
  // On a long page the area stays at the window bottom, so measure at the end of the page.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const action = await box(page.getByTestId('bottom-area').getByRole('button', { name: button }))
  near(action.width, 300)
  near(action.x + action.width, edges.right)
  const end = await box(papers.first())
  expect(action.y).toBeGreaterThanOrEqual(end.y + end.height - 1)
  await page.evaluate(() => window.scrollTo(0, 0))
  return { edges, items }
}

test('at 1280 px a bill with a photo has columns of 250 px, the items, and 300 px', async ({ app, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openAssign(app, page, ['Ana', 'Ben', 'Chloe'])
  const { edges, items } = await expectItemsAndTotals(page, '4 left to assign')
  const photo = await box(page.getByRole('img', { name: 'Your photo of the receipt' }))
  near(photo.x, edges.left)
  near(photo.width, 250)
  near(items.x - (photo.x + photo.width), 24)
  near(photo.y, items.y)
})

test('at 1280 px a manual bill has no empty side column', async ({ app, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await app.open()
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await addPeople(page, ['Ana', 'Ben'])
  await page.getByRole('button', { name: 'Check the items' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Coffee')
  await page.getByLabel('Price for one').fill('10')
  await page.getByRole('button', { name: 'The items are correct' }).click()
  await expect(page).toHaveURL(/step=assign/)
  const { edges, items } = await expectItemsAndTotals(page, '1 left to assign')
  await expect(page.getByRole('img', { name: 'Your photo of the receipt' })).toHaveCount(0)
  near(items.x, edges.left)
})

test('the side photo appears at 1,024 px, and the weight control keeps the focus', async ({ app, page }) => {
  await page.setViewportSize({ width: 1023, height: 800 })
  await openAssign(app, page, ['Ana', 'Ben', 'Chloe'])
  await assignItem(page, 'Chicken Satay', ['Ana', 'Ben'])
  await page.getByRole('button', { name: 'Not equal for Chicken Satay' }).click()
  const more = page.getByRole('button', { name: 'One share more for Ben' })
  await more.focus()
  const photo = page.getByRole('img', { name: 'Your photo of the receipt' })
  // Three people keep all items open, so only the side slot and the totals column change.
  for (const width of [1024, 1023, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(photo).toHaveCount(width < 1024 ? 0 : 1)
    await expect(more).toBeFocused()
    await expect(page.getByRole('button', { name: 'Split Chicken Satay equally' })).toBeVisible()
  }
  await more.press('Enter')
  await expect(page.getByRole('group', { name: 'Ben, 2 shares' })).toBeVisible()
})
