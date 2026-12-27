import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { addPeople, assignAll, assignItem, choosePhoto, openAssign, SAMPLE_SHARES } from './walk'

/** Expects the hand on each visible control of the page. */
async function expectHand(page: Page) {
  // Playwright gives a file input the role `button`. Its label is the visible control.
  const controls = page
    .getByRole('button')
    .and(page.locator(':not(input)'))
    .or(page.getByRole('link'))
    .or(page.getByRole('combobox'))
    .or(page.getByRole('switch'))
    .filter({ visible: true })
  await expect(controls).not.toHaveCount(0)
  const count = await controls.count()
  for (let i = 0; i < count; i++) await expect(controls.nth(i)).toHaveCSS('cursor', 'pointer')
}

test('each control shows the hand on each step and on Privacy', async ({ app, page }) => {
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const caption = (text: string) => page.getByText(text, { exact: true })

  await app.open()
  await expectHand(page)
  await expect(caption('Choose a photo')).toHaveCSS('cursor', 'pointer')

  await choosePhoto(page)
  await expect(button('Enlarge photo')).toBeVisible()
  await expectHand(page)

  await button('Use this photo').click()
  await expect(page).toHaveURL(/step=people/)
  await addPeople(page, ['Ana', 'Ben', 'Chloe'])
  // One button goes away when the parse ends.
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await expectHand(page)

  await button('Check the items').click()
  await expect(page).toHaveURL(/step=review/)
  await button(/Nasi Goreng Special/).click()
  await expect(caption('Price for one')).toHaveCSS('cursor', 'pointer')
  await expect(page.getByLabel('Price for one')).toHaveCSS('cursor', 'text')
  await expectHand(page)

  await button('The items are correct').click()
  await expect(page).toHaveURL(/step=assign/)
  await expect(button('4 left to assign')).toHaveCSS('cursor', 'pointer')
  await expectHand(page)
  await assignAll(page, SAMPLE_SHARES)
  await expect(button('See who pays what')).toBeVisible()
  await expectHand(page)

  await button('See who pays what').click()
  await expect(page).toHaveURL(/step=results/)
  await expectHand(page)

  await page.getByRole('main').getByRole('link', { name: 'Privacy', exact: true }).click()
  await expect(page).toHaveURL(/\/privacy/)
  await expect(caption('Count my visits')).toHaveCSS('cursor', 'pointer')
  await expectHand(page)
})

test('"+" shows "not allowed" at 99 shares, and the hand below 99', async ({ app, page }) => {
  test.slow()
  const TEA = 'Iced Lemon Tea'
  await openAssign(app, page, ['Ana', 'Ben'])
  await assignItem(page, TEA, ['Ana', 'Ben'])
  await page.getByRole('button', { name: `Not equal for ${TEA}` }).click()
  const more = page.getByRole('button', { name: 'One share more for Ana' })
  await expect(more).toHaveCSS('cursor', 'pointer')

  // A click at 99 would wait, because Playwright waits for an enabled control.
  for (let shares = 1; shares < 99; shares++) await more.click()
  await expect(page.getByRole('group', { name: 'Ana, 99 shares' })).toBeVisible()
  await expect(more).toHaveCSS('cursor', 'not-allowed')

  await page.getByRole('button', { name: 'One share less for Ana' }).click()
  await expect(more).toHaveCSS('cursor', 'pointer')
})
