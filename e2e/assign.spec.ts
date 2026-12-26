import { test, expect } from './fixtures'
import { assignAll, assignItem, openAssign, SAMPLE_SHARES } from './walk'

test.use({ viewport: { width: 360, height: 740 } })

const NAMES = ['Ana', 'Ben', 'Chloe']

test('a tap adds and removes a person', async ({ app, page }) => {
  await openAssign(app, page, NAMES)
  const nasi = page.getByRole('listitem').filter({ hasText: 'Nasi Goreng Special' })
  await expect(nasi).toContainText('×2')
  await expect(nasi).toContainText('$90.00')
  await expect(nasi).toContainText('Nobody yet')
  await assignItem(page, 'Nasi Goreng Special', ['Ana'])
  const ana = nasi.getByRole('button', { name: 'Ana', exact: true })
  await expect(ana).toHaveAttribute('aria-pressed', 'true')
  await expect(ana.locator('svg')).toBeVisible()
  await expect(nasi).toContainText('Not shared')
  await assignItem(page, 'Nasi Goreng Special', ['Ben'])
  await expect(nasi).toContainText('$45.00 each')
  await ana.click()
  await expect(ana).toHaveAttribute('aria-pressed', 'false')
})

test('"Everyone" and "Clear"', async ({ app, page }) => {
  await openAssign(app, page, NAMES)
  await page.getByRole('button', { name: 'Everyone for Iced Lemon Tea' }).click()
  const tea = page.getByRole('group', { name: 'Iced Lemon Tea' })
  await expect(tea.getByRole('button', { pressed: true })).toHaveCount(3)
  const clear = page.getByRole('button', { name: 'Clear Iced Lemon Tea' })
  await expect(clear).toBeFocused()
  await clear.click()
  await expect(tea.getByRole('button', { pressed: true })).toHaveCount(0)
})

test('the main button counts, and goes to the first open item', async ({ app, page }) => {
  await openAssign(app, page, NAMES)
  await assignItem(page, 'Nasi Goreng Special', ['Ana'])
  await expect(page.getByTestId('paper').getByText('1 of 4 items assigned')).toBeVisible()
  await page.getByRole('button', { name: '3 left to assign' }).click()
  await expect(page.getByRole('heading', { name: /Chicken Satay/ })).toBeFocused()
  await expect(page).toHaveURL(/step=assign/)
})

test('all items assigned opens Results', async ({ app, page }) => {
  await openAssign(app, page, NAMES)
  await assignAll(page, SAMPLE_SHARES)
  await expect(page.getByTestId('paper').getByText('4 of 4 items assigned')).toBeVisible()
  await page.getByRole('button', { name: 'See who pays what' }).click()
  await expect(page).toHaveURL(/step=results/)
})
