import type { Page } from '@playwright/test'
import { test, expect, samplePhoto } from './fixtures'
import { addPeople, openPeople } from './walk'
import { PARSE_FAILURE_MESSAGES } from '../src/utils/parse-error'

test.use({ viewport: { width: 360, height: 740 } })

/** The photo picker has its own empty alert, so the heading selects the failure. */
const failure = (page: Page) => page.getByRole('alert').filter({ has: page.getByRole('heading') })

test('a photo that is not readable: retry, and the names stay', async ({ app, page }) => {
  app.replyWith({ status: 422 }, {})
  await openPeople(app, page)
  await addPeople(page, ['Ana', 'Ben', 'Chloe'])
  await expect(page.getByLabel('Name of person 1', { exact: true })).toHaveValue('Ana')
  const alert = failure(page)
  await expect(alert.getByRole('heading', { name: 'The photo was not readable' })).toBeVisible()
  await expect(alert).toContainText(PARSE_FAILURE_MESSAGES['not-readable'])
  await expect(alert.getByRole('button')).toHaveCount(0)
  await expect(page.getByText(/show all four edges/)).toHaveCount(1)
  await expect(page.getByText('Your 3 names are still here.')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Your photo of the receipt' })).toBeVisible()

  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page).toHaveURL(/step=people/)
  await expect(page.locator(':focus')).toContainText('The photo was not readable')

  await page.getByRole('button', { name: 'Try the same photo again' }).click()
  await expect(alert).toHaveCount(0)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  expect(app.parseCalls()).toBe(2)
  await expect(page.getByLabel('Name of person 3')).toHaveValue('Chloe')
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page).toHaveURL(/step=review/)
})

for (const [status, reason] of [[429, 'limit'], [503, 'busy']] as const) {
  test(`${reason}: manual entry is the first action`, async ({ app, page }) => {
    app.replyWith({ status })
    await openPeople(app, page)
    await expect(failure(page)).toContainText(PARSE_FAILURE_MESSAGES[reason])
    const actions = page.getByRole('group', { name: 'What to do next' })
    await expect(actions).toHaveText(
      /Enter the items by hand[\s\S]*Try the same photo again[\s\S]*Take another photo/
    )
  })
}

test('no reply, and then manual entry', async ({ app, page }) => {
  app.replyWith({ abort: true })
  await openPeople(app, page)
  await addPeople(page, ['Ana'])
  await expect(failure(page)).toContainText(PARSE_FAILURE_MESSAGES.network)
  await expect(page.getByText('Your 1 name is still here.')).toBeVisible()
  await expect(page.getByLabel('Add a name')).toBeFocused()
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await expect(failure(page)).toHaveCount(0)
  await expect(page.getByLabel('Name of person 1')).toHaveValue('Ana')
  await expect(page.getByLabel('Add a name')).toBeFocused()
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page).toHaveURL(/step=review/)
})

for (const pending of [true, false]) {
  test('manual count after ' + (pending ? 'pending read' : 'failure'), async ({ app, page }) => {
    app.replyWith(pending ? { delayMs: 20_000 } : { status: 422 })
    await openPeople(app, page)
    await expect(pending ? page.getByRole('progressbar') : failure(page)).toBeVisible()
    await expect(page.getByText('Step 2 of 5')).toBeVisible()
    await addPeople(page, ['Ana'])
    await page.getByRole('button', { name: 'Enter the items by hand' }).click()
    await expect(page.getByText('Step 1 of 4')).toBeVisible()
    await page.getByRole('button', { name: 'Check the items' }).click()
    await expect(page.getByText('Step 2 of 4')).toBeVisible()
  })
}

test('another photo opens the Photo page', async ({ app, page }) => {
  app.replyWith({ status: 422 })
  await openPeople(app, page)
  await page
    .getByLabel('Take another photo', { exact: true })
    .setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: samplePhoto.buffer })
  await expect(page).toHaveURL(/step=photo/)
  // One tap on Back leaves the Photo page, so the history has no second entry for it.
  await expect(page.getByRole('heading', { name: 'Can you read each line?' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
})
