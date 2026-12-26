import { test, expect } from './fixtures'
import { assignItem, openAssign } from './walk'

test.use({ viewport: { width: 360, height: 740 } })

const TEA = 'Iced Lemon Tea' // 3 × $12.00

test('shares that are not equal, and back to equal', async ({ app, page }) => {
  await openAssign(app, page, ['Ana', 'Ben', 'Chloe'])
  const item = page.getByRole('listitem').filter({ hasText: TEA })
  const notEqual = page.getByRole('button', { name: `Not equal for ${TEA}` })
  await assignItem(page, TEA, ['Ana'])
  await expect(notEqual).toHaveCount(0)
  await assignItem(page, TEA, ['Ben'])
  await notEqual.click()
  await page.getByRole('button', { name: 'One share more for Ana' }).click()
  await expect(item.getByRole('group', { name: 'Ana, 2 shares' })).toContainText('$24.00')
  await expect(item.getByRole('group', { name: 'Ben, 1 share' })).toContainText('$12.00')
  await expect(item).not.toContainText('each')
  await expect(page.getByText(/counted/)).toHaveCount(0)

  await page.getByRole('button', { name: `Split ${TEA} equally` }).click()
  await expect(item).toContainText('$18.00 each')
  await expect(notEqual).toBeFocused()
})

test('− at 1 removes the person, and the focus stays in the item', async ({ app, page }) => {
  await openAssign(app, page, ['Ana', 'Ben', 'Chloe'])
  const less = (name: string) => page.getByRole('button', { name: `One share less for ${name}` })
  const chips = page.getByRole('group', { name: TEA })
  await assignItem(page, TEA, ['Ana', 'Ben', 'Chloe'])
  await page.getByRole('button', { name: `Not equal for ${TEA}` }).click()
  await expect(less('Ana')).toBeFocused()

  await less('Ben').click()
  await expect(less('Ben')).toHaveCount(0)
  await expect(less('Chloe')).toBeFocused()
  await chips.getByRole('button', { name: 'Ben', exact: true }).click()
  await expect(less('Ben')).toBeFocused()

  await less('Ben').click()
  await less('Chloe').click()
  await expect(less('Ana')).toHaveCount(0)
  await expect(chips.getByRole('button', { name: 'Chloe', exact: true })).toBeFocused()
  await expect(chips.getByRole('button', { name: 'Ana', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('the rows show again after Back', async ({ app, page }) => {
  await openAssign(app, page, ['Ana', 'Ben'])
  await assignItem(page, TEA, ['Ana', 'Ben'])
  await page.getByRole('button', { name: `Not equal for ${TEA}` }).click()
  await page.getByRole('button', { name: 'One share more for Ana' }).click()
  await page.goBack()
  await page.getByRole('button', { name: 'The items are correct' }).click()
  await expect(page.getByRole('group', { name: 'Ana, 2 shares' })).toContainText('$24.00')
})

test('− back to 1 keeps the rows after Back', async ({ app, page }) => {
  await openAssign(app, page, ['Ana', 'Ben'])
  await assignItem(page, TEA, ['Ana', 'Ben'])
  await page.getByRole('button', { name: `Not equal for ${TEA}` }).click()
  await page.getByRole('button', { name: 'One share more for Ana' }).click()
  await page.goBack()
  await page.getByRole('button', { name: 'The items are correct' }).click()
  const less = page.getByRole('button', { name: 'One share less for Ana' })
  await less.click()
  await expect(page.getByRole('group', { name: 'Ana, 1 share' })).toBeVisible()
  await expect(less).toBeFocused()
})
