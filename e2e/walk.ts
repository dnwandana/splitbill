import type { Page } from '@playwright/test'
import { expect, samplePhoto, type AppFixture } from './fixtures'

/** Selects the sample photo on the start page. The Photo page opens. */
export async function choosePhoto(page: Page): Promise<void> {
  await page.getByLabel('Choose a photo', { exact: true }).setInputFiles(samplePhoto)
  await expect(page).toHaveURL(/step=photo/)
}

/** Opens the app, sends the sample photo, and stops on People. */
export async function openPeople(app: AppFixture, page: Page): Promise<void> {
  await app.open()
  await choosePhoto(page)
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await expect(page).toHaveURL(/step=people/)
}

/** Types each name on People, and presses Enter. */
export async function addPeople(page: Page, names: string[]): Promise<void> {
  for (const name of names) {
    await page.getByLabel('Add a name').fill(name)
    await page.getByLabel('Add a name').press('Enter')
  }
}

/** Goes from the start to Review, with these names. */
export async function openReview(app: AppFixture, page: Page, names: string[]): Promise<void> {
  await openPeople(app, page)
  await addPeople(page, names)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page).toHaveURL(/step=review/)
}

/** Gives Ana $62.70, Ben $104.50, and Chloe $39.60 with the sample receipt. */
export const SAMPLE_SHARES: Record<string, string[]> = {
  'Nasi Goreng Special': ['Ana', 'Ben'],
  'Chicken Satay': ['Ben'],
  'Iced Lemon Tea': ['Ana', 'Ben', 'Chloe'],
  'Fried Tofu': ['Chloe']
}

/** Goes from the start to Assign, with these names. */
export async function openAssign(app: AppFixture, page: Page, names: string[]): Promise<void> {
  await openReview(app, page, names)
  await page.getByRole('button', { name: 'The items are correct' }).click()
  await expect(page).toHaveURL(/step=assign/)
}

/** Taps these names on one item. */
export async function assignItem(page: Page, item: string, names: string[]): Promise<void> {
  const closed = page.locator('button[aria-expanded="false"]').filter({ hasText: item })
  if (await closed.count()) await closed.click()
  const group = page.getByRole('group', { name: item })
  for (const name of names) await group.getByRole('button', { name, exact: true }).click()
}

/** Taps the names on each item. */
export async function assignAll(page: Page, shares: Record<string, string[]>): Promise<void> {
  for (const [item, names] of Object.entries(shares)) await assignItem(page, item, names)
}

/** Goes from the start to Results. The default gives $62.70, $104.50, and $39.60. */
export async function openResults(
  app: AppFixture,
  page: Page,
  names: string[] = ['Ana', 'Ben', 'Chloe'],
  shares: Record<string, string[]> = SAMPLE_SHARES
): Promise<void> {
  await openAssign(app, page, names)
  await assignAll(page, shares)
  await page.getByRole('button', { name: 'See who pays what' }).click()
  await expect(page).toHaveURL(/step=results/)
}
