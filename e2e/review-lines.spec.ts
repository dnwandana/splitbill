import { test, expect } from './fixtures'
import { addPeople, assignAll, openReview } from './walk'

test.use({ viewport: { width: 360, height: 740 } })

test('one line opens at a time, and a comma is a decimal sign', async ({ app, page }) => {
  await openReview(app, page, ['Ana'])
  const nasi = page.getByRole('button', { name: /^Nasi Goreng Special ×2/ })
  await expect(nasi).toContainText('$90.00')
  await nasi.click()
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused()
  await page.getByLabel('Price for one').fill('12,50')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(nasi).toContainText('$25.00')
  await expect(nasi).toBeFocused()
  await nasi.click()
  await page.getByRole('button', { name: /^Chicken Satay/ }).click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Chicken Satay')
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(1)
})

test('an invalid number gives a message and stops the page', async ({ app, page }) => {
  await openReview(app, page, ['Ana'])
  await page.getByRole('button', { name: /^Chicken Satay/ }).click()
  const price = page.getByLabel('Price for one')
  await price.fill('1,234.50')
  await expect(price).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText('Type a price such as 12.50, with no thousands sign.')).toBeVisible()
  for (const name of ['Done', 'The items are correct', /^Fried Tofu/]) {
    await page.getByRole('button', { name }).click()
    await expect(price).toBeFocused()
    await expect(price).toHaveValue('1,234.50')
  }
  await price.fill('38')
  await page.getByLabel('Quantity').fill('0')
  await expect(page.getByText('Type a number above 0, such as 2.')).toBeVisible()
})

test('deletes and adds lines, and an empty line goes away', async ({ app, page }) => {
  await openReview(app, page, ['Ana'])
  await page.getByRole('button', { name: /^Chicken Satay/ }).click()
  await page.getByRole('button', { name: 'Delete Chicken Satay' }).click()
  await expect(page.getByRole('button', { name: /^Iced Lemon Tea/ })).toBeFocused()
  await page.getByRole('button', { name: 'Add a line' }).click()
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'The items are correct' }).click()
  await expect(page).toHaveURL(/step=assign/)
  await page.goBack()
  await expect(page.getByRole('button', { name: 'New line' })).toHaveCount(0)
})

test('a bill with no item cannot continue', async ({ app, page }) => {
  await openReview(app, page, ['Ana'])
  for (const name of ['Nasi Goreng Special', 'Chicken Satay', 'Iced Lemon Tea', 'Fried Tofu']) {
    await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
    await page.getByRole('button', { name: `Delete ${name}` }).click()
  }
  await expect(page.getByRole('button', { name: 'Add a line' })).toBeFocused()
  await page.getByRole('button', { name: 'The items are correct' }).click()
  const reason = page.getByTestId('paper').getByText('Add one item with a price above 0.')
  await expect(reason).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add a line' })).toBeFocused()
  await expect(page).toHaveURL(/step=review/)
  await page.getByRole('button', { name: 'Add a line' }).click()
  await page.getByLabel('Price for one').fill('10')
  await expect(reason).toHaveCount(0)
})

test('manual entry starts with one open, empty line', async ({ app, page }) => {
  await app.open()
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await addPeople(page, ['Ana'])
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('')
  await page.getByLabel('Price for one').fill('10')
  await page.getByRole('button', { name: 'The items are correct' }).click()
  await expect(page).toHaveURL(/step=assign/)
})

test('a price that the new currency permits goes into the bill', async ({ app, page }) => {
  await openReview(app, page, ['Ana'])
  const currency = page.getByRole('combobox', { name: 'Currency' })
  const price = page.getByLabel('Price for one')
  await currency.selectOption('JPY')
  await page.getByRole('button', { name: /^Chicken Satay/ }).click()
  await price.fill('12.50')
  await expect(price).toHaveAttribute('aria-invalid', 'true')
  await currency.selectOption('USD')
  await expect(price).not.toHaveAttribute('aria-invalid', 'true')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: /^Chicken Satay/ })).toContainText('$12.50')
})

test('a saved price stays valid when the new currency has no decimals', async ({ app, page }) => {
  await openReview(app, page, ['Ana'])
  await page.getByRole('button', { name: /^Chicken Satay/ }).click()
  const price = page.getByLabel('Price for one')
  await price.fill('12.50')
  await page.getByRole('combobox', { name: 'Currency' }).selectOption('JPY')
  await expect(price).toHaveValue('12.5')
  await expect(price).not.toHaveAttribute('aria-invalid', 'true')
  await price.fill('20')
  await price.fill('12.5')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('combobox', { name: 'Currency' }).selectOption('USD')
  await expect(page.getByRole('button', { name: /^Chicken Satay/ })).toContainText('$12.50')
})

test('a click on Delete works while an empty price has the focus', async ({ app, page }) => {
  await openReview(app, page, ['Ana'])
  await page.getByRole('button', { name: 'Add a line' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Tea')
  await page.getByLabel('Price for one').focus()
  const button = page.getByRole('button', { name: 'Delete Tea' })
  const box = (await button.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  // The page has time to move the button between the two events.
  await page.waitForTimeout(80)
  await page.mouse.up()
  await expect(button).toHaveCount(0)
})

test('a manual bill goes to Results: an empty line, a line with no name, and no tax', async ({ app, page }) => {
  await app.open()
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await addPeople(page, ['Ana', 'Ben'])
  await page.getByRole('button', { name: 'Check the items' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Coffee')
  await page.getByLabel('Price for one').fill('10')
  await page.getByRole('button', { name: 'Add a line' }).click()
  await page.getByLabel('Price for one').fill('5')
  await page.getByRole('button', { name: 'Add a line' }).click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('')
  await page.getByRole('button', { name: 'The items are correct' }).click()
  await expect(page).toHaveURL(/step=assign/)
  await assignAll(page, { 'Coffee': ['Ana', 'Ben'], 'Item 2': ['Ben'] })
  await page.getByRole('button', { name: 'See who pays what' }).click()
  await expect(page).toHaveURL(/step=results/)
  const papers = page.getByTestId('paper')
  await expect(papers.filter({ hasText: 'Ana' }).first()).toContainText('$5.00')
  await expect(papers.filter({ hasText: 'Ben' }).last()).toContainText('$10.00')
  await expect(page.getByText('Tax and service')).toHaveCount(0)
})

test('photo comparison preserves the price and position', async ({ app, page }) => {
  app.replyWith({
    receipt: {
      items: Array.from({ length: 24 }, (_, i) => ({
        name: i === 3 ? 'Chicken Satay' : 'Dish ' + i,
        quantity: 1,
        price: 38
      })),
      tax: 0,
      total: 912
    }
  })
  await openReview(app, page, ['Ana'])
  await page.getByRole('button', { name: /^Chicken Satay/ }).click()
  const price = page.getByLabel('Price for one')
  await price.fill('38.4')
  const thumb = page.getByRole('button', { name: 'Show the photo of the receipt' })
  await page.evaluate(() => scrollTo(0, 120))
  await thumb.focus()
  const y = await page.evaluate(() => scrollY)
  expect(y).toBeGreaterThan(0)
  await thumb.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(thumb).toBeFocused()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(y)
  await price.focus()
  await page.setViewportSize({ width: 1024, height: 800 })
  await expect(price).toBeFocused()
  await expect(price).toHaveValue(/^38\.40?$/)
  await expect(page.getByRole('img', { name: 'Your photo of the receipt' })).toBeVisible()
  await expect(thumb).toBeHidden()
})
