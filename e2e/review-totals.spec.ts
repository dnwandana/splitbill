import { test, expect, sampleReceipt } from './fixtures'
import { addPeople, openReview } from './walk'

test.use({ viewport: { width: 360, height: 740 } })

const SAME = 'Same as the total on the receipt.'

test('equal totals, and a price edit keeps the printed total', async ({
  app,
  page
}) => {
  await openReview(app, page, ['Ana'])
  const paper = page.getByTestId('paper')
  await expect(
    page.getByRole('textbox', { name: 'Tax and service' })
  ).toHaveValue('18.80')
  await expect(paper).toContainText('$206.80')
  await expect(paper.getByText(SAME)).toBeVisible()
  await page.getByRole('button', { name: /^Fried Tofu/ }).click()
  await page.getByLabel('Price for one').fill('20')
  await expect(
    page.getByRole('button', { name: 'Add $4.00 to tax and service' })
  ).toBeVisible()
  await expect(paper).toContainText('$202.80')
})

test('the printed total is higher', async ({ app, page }) => {
  app.replyWith({ receipt: { ...sampleReceipt, total: 210 } })
  await openReview(app, page, ['Ana'])
  await page
    .getByRole('button', { name: 'Add $3.20 to tax and service' })
    .click()
  await expect(
    page.getByRole('textbox', { name: 'Tax and service' })
  ).toHaveValue('22.00')
  await expect(page.locator(':focus')).toContainText(SAME)
})

test('the tax is in the prices', async ({ app, page }) => {
  app.replyWith({ receipt: { ...sampleReceipt, total: 188 } })
  await openReview(app, page, ['Ana'])
  await page
    .getByRole('button', { name: 'The tax is already in the prices' })
    .click()
  await expect(
    page.getByRole('textbox', { name: 'Tax and service' })
  ).toHaveValue('0.00')
  await expect(page.getByTestId('paper').getByText(SAME)).toBeVisible()
})

test('the printed total is lower, and the person can continue', async ({
  app,
  page
}) => {
  app.replyWith({ receipt: { ...sampleReceipt, total: 200 } })
  await openReview(app, page, ['Ana'])
  await expect(
    page.getByText(
      'The receipt says $200.00. That is $6.80 less. Check the lines.'
    )
  ).toBeVisible()
  await expect(
    page.getByRole('button', {
      name: /to tax and service|already in the prices/
    })
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'The items are correct' }).click()
  await expect(page).toHaveURL(/step=assign/)
})

test('a printed total of 0 gives no comparison', async ({ app, page }) => {
  app.replyWith({ receipt: { ...sampleReceipt, total: 0 } })
  await openReview(app, page, ['Ana'])
  await expect(page.getByTestId('paper')).toContainText('$206.80')
  await expect(page.getByText(/on the receipt\.|The receipt says/)).toHaveCount(
    0
  )
})

test('an invalid tax stops the main button', async ({ app, page }) => {
  await openReview(app, page, ['Ana'])
  const tax = page.getByRole('textbox', { name: 'Tax and service' })
  await tax.fill('1.234,50')
  await expect(
    page.getByText('Type an amount such as 12.50, with no thousands sign.')
  ).toBeVisible()
  await page.getByRole('button', { name: 'The items are correct' }).click()
  await expect(tax).toBeFocused()
  await expect(page).toHaveURL(/step=review/)
})

test('the photo opens, and the currency changes', async ({ app, page }) => {
  await openReview(app, page, ['Ana'])
  const thumb = page.getByRole('button', {
    name: 'Show the photo of the receipt'
  })
  await thumb.click()
  await expect(
    page
      .getByRole('dialog')
      .getByRole('img', { name: 'Your photo of the receipt' })
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(thumb).toBeFocused()
  await page.getByRole('combobox', { name: 'Currency' }).selectOption('JPY')
  await expect(
    page.getByRole('button', { name: /^Nasi Goreng Special/ })
  ).toContainText('¥90')
})

test('manual entry has no photo and no comparison', async ({ app, page }) => {
  await app.open()
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await addPeople(page, ['Ana'])
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(
    page.getByRole('textbox', { name: 'Tax and service' })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Show the photo of the receipt' })
  ).toHaveCount(0)
  await expect(page.getByText('Tap the photo to compare.')).toHaveCount(0)
})

test('a tax that the new currency permits is valid again', async ({
  app,
  page
}) => {
  await openReview(app, page, ['Ana'])
  const currency = page.getByRole('combobox', { name: 'Currency' })
  const tax = page.getByRole('textbox', { name: 'Tax and service' })
  await currency.selectOption('JPY')
  await tax.fill('12.50')
  await expect(tax).toHaveAttribute('aria-invalid', 'true')
  await currency.selectOption('USD')
  await expect(tax).not.toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByTestId('paper')).toContainText('$200.50')
})

test('the live text does not say that different totals are equal', async ({
  app,
  page
}) => {
  app.replyWith({
    receipt: {
      items: [{ name: 'Tea', quantity: 1, price: 10.3 }],
      tax: 0.4,
      total: 15
    }
  })
  await openReview(app, page, ['Ana'])
  await page.getByRole('combobox', { name: 'Currency' }).selectOption('JPY')
  await page.getByRole('button', { name: 'Add ¥4 to tax and service' }).click()
  await expect(
    page.getByText('The receipt says ¥15. That is ¥1 more.')
  ).toBeVisible()
  await expect(page.getByText(SAME)).toHaveCount(0)
})

test('correcting satay reconciles the printed total', async ({ app, page }) => {
  app.replyWith({
    receipt: {
      items: [
        { name: 'Rice', price: 45, quantity: 2 },
        { name: 'Satay', price: 48, quantity: 1 }
      ],
      tax: 0,
      total: 128
    }
  })
  await openReview(app, page, ['Ana'])
  const total = page.getByRole('group', { name: 'Computed total' })
  await expect(total).toContainText('$138.00')
  const taxEdge = await page.getByLabel('Tax and service', { exact: true }).evaluate(input => {
    const style = getComputedStyle(input)
    return input.getBoundingClientRect().right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth)
  })
  const totalEdge = await total.getByText('$138.00').evaluate(span => span.getBoundingClientRect().right)
  expect(Math.abs(taxEdge - totalEdge)).toBeLessThan(1)
  await expect(
    page.getByText(
      'The receipt says $128.00. That is $10.00 less. Check the lines.'
    )
  ).toBeVisible()
  await page.getByRole('button', { name: /^Satay/ }).click()
  await page.getByLabel('Price for one').fill('38')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(total).toContainText('$128.00')
  await expect(page.getByText(SAME)).toBeVisible()
})
