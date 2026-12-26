import { test, expect } from './fixtures'

const HEADING = 'Split the bill by item.'

for (const step of [
  'photo',
  'people',
  'review',
  'assign',
  'results',
  'unknown'
]) {
  test(`a direct visit to ?step=${step} ends at the start page`, async ({
    app,
    page
  }) => {
    await app.open(`/?step=${step}`)
    await expect(page).toHaveURL(/\/$/)
    await expect(
      page.getByRole('heading', { level: 1, name: HEADING })
    ).toBeVisible()
  })
}

test('the server renders the start page for a step', async ({ request }) => {
  const response = await request.get('http://127.0.0.1:3918/?step=review')
  expect(response.status()).toBe(200)
  expect(
    (await response.text())
      .match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]
      ?.replace(/<[^>]*>/g, '')
      .trim()
  ).toBe(HEADING)
})

test('the guard leaves no extra entry in the history', async ({
  app,
  page
}) => {
  await app.open('/?step=review')
  await expect(page).toHaveURL(/\/$/)
  expect(await page.evaluate(() => window.history.state.back)).toBeNull()
})

test('manual entry has four steps and Back returns to Start', async ({
  app,
  page
}) => {
  await app.open()
  await expect(page.getByText(/^\s*Step \d of \d\s*$/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await expect(page.getByText('Step 1 of 4', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByText(/^\s*Step \d of \d\s*$/)).toHaveCount(0)
})
