import { ANSWERED_NO, ANSWERED_YES } from './consent-state.ts'
import { test, expect } from './fixtures'
import type { AppFixture } from './fixtures'

const views = (app: AppFixture) =>
  app.umami.filter((send) => send.type === 'event' && !send.payload.name)
const names = (app: AppFixture) =>
  app.umami.map((send) => send.payload.name).filter(Boolean)

test.describe('with a stored "Yes"', () => {
  test.use({ storageState: ANSWERED_YES })

  test('one script, and one page view with the campaign tags only', async ({ page, app }) => {
    await app.open('/?utm_source=chat&name=Ana')
    await expect.poll(() => views(app).length).toBe(1)
    expect(views(app)[0]!.payload.url).toBe('https://splitbill.wandana.dev/?utm_source=chat')
    const script = page.locator('script[src="/scripts/umami.js"]')
    await expect(script).toHaveCount(1)
    await expect(script).toHaveAttribute('data-domains', 'splitbill.wandana.dev')
    await expect(script).not.toHaveAttribute('data-do-not-track')
  })

  test('an event goes to Umami, and a step adds no page view', async ({ page, app }) => {
    await app.open()
    await expect.poll(() => views(app).length).toBe(1)
    await page.getByRole('button', { name: 'Enter the items by hand' }).click()
    await expect(page).toHaveURL(/step=people/)
    await expect.poll(() => names(app)).toEqual(['manual-started'])
    await page.waitForTimeout(600) // the tracker waits 300 ms before a page view
    expect(views(app)).toHaveLength(1)
  })
})

test.describe('with a stored "No"', () => {
  test.use({ storageState: ANSWERED_NO })

  test('the stored Off stops all sends', async ({ page, app }) => {
    await app.open()
    await expect(page.locator('script[src="/scripts/umami.js"]')).toHaveCount(0)
    await page.getByRole('button', { name: 'Enter the items by hand' }).click()
    await page.waitForTimeout(600)
    expect(app.umami).toEqual([])
  })
})
