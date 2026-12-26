import { test, expect } from './fixtures'

const TITLE = 'SplitBill: Split the bill by item.'
const DESCRIPTION =
  'Take a photo of the receipt. An AI model reads the items, and you tap who had what. Each person sees their share with tax and service. Free, with no account.'

test('an unknown address shows the error page with one link', async ({
  page,
  app
}) => {
  await app.open('/no-such-page')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'This page does not exist'
  )
  const main = page.getByRole('main')
  await expect(main).not.toContainText(/404|no-such-page|Error:/)
  await expect(main.getByRole('link')).toHaveCount(1)
  await main.getByRole('link', { name: 'Go to the start page' }).click()
  // The photo control is a file input with a label, not a button.
  await expect(page.getByText('Take a photo', { exact: true })).toBeVisible()
})

test('the start page has true page tags', async ({ page, app }) => {
  await app.open()
  await expect(page).toHaveTitle(TITLE)
  for (const selector of [
    'meta[property="og:title"]',
    'meta[name="twitter:title"]'
  ])
    await expect(page.locator(selector)).toHaveAttribute('content', TITLE)
  for (const selector of [
    'meta[name="description"]',
    'meta[property="og:description"]'
  ])
    await expect(page.locator(selector)).toHaveAttribute('content', DESCRIPTION)
  const json = await page
    .locator('script[type="application/ld+json"]')
    .textContent()
  expect(JSON.parse(json!)).toMatchObject({
    '@type': 'WebApplication',
    name: 'SplitBill',
    url: 'https://splitbill.wandana.dev/',
    description: DESCRIPTION
  })
})
