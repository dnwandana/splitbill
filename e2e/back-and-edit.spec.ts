import type { Page } from '@playwright/test'
import { test, expect, samplePhoto, sampleReceipt } from './fixtures'

const ITEMS = sampleReceipt.items.map((item) => item.name)

async function choosePhoto(page: Page, button: string) {
  // The photo controls are file inputs with labels.
  await page.getByLabel(button, { exact: true }).setInputFiles(samplePhoto)
}
async function addPeople(page: Page, names: string[]) {
  for (const name of names) {
    await page.getByRole('textbox', { name: /name/i }).first().fill(name)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
  }
}
async function toReview(page: Page, names: string[]) {
  await choosePhoto(page, 'Choose a photo')
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await addPeople(page, names)
  // The button is active before the reply, so wait for the end of the parse.
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page).toHaveURL(/step=review/)
}
const chip = (page: Page, item: string, person: string) =>
  page.getByRole('group', { name: item }).getByRole('button', { name: person })

/** Gives each item to the persons of the same index in `owners`. */
async function toResults(page: Page, owners: string[][]) {
  await page.getByRole('button', { name: 'The items are correct' }).click()
  for (const [index, people] of owners.entries())
    for (const person of people) await chip(page, ITEMS[index]!, person).click()
  await page.getByRole('button', { name: 'See who pays what' }).click()
  await expect(page).toHaveURL(/step=results/)
}
const paperOf = (page: Page, person: string) =>
  page.getByTestId('paper').filter({ hasText: person })
const ALL = ITEMS.map(() => ['Ana', 'Ben'])

test('Back goes one step back, on the page and on the phone', async ({ page, app }) => {
  await app.open()
  await toReview(page, ['Ana'])
  await page.goBack()
  await expect(page).toHaveURL(/step=people/)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL(/step=photo/)
  await page.goBack()
  await expect(page).toHaveURL(/^[^?]*$/)
})

test('Back, a price edit, and Forward show the new amounts', async ({ page, app }) => {
  await app.open()
  await toReview(page, ['Ana', 'Ben'])
  await toResults(page, ALL)
  await expect(paperOf(page, 'Ana')).toContainText('$103.40')
  await page.goBack()
  await page.goBack()
  // The URL changes before the page does, so wait for the heading.
  await expect(page.getByRole('heading', { name: 'Is this correct?' })).toBeVisible()
  await page.getByRole('button', { name: /^Nasi Goreng Special/ }).click()
  await page.getByLabel('Price').fill('50')
  await page.getByLabel('Price').press('Tab')
  await page.goForward()
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Who pays what' })).toBeVisible()
  // (198 + 18.80) / 2
  await expect(paperOf(page, 'Ana')).toContainText('$108.40')
  await expect(paperOf(page, 'Ben')).toContainText('$108.40')
})

test('a removed person blocks Results, and no index moves to a wrong person', async ({ page, app }) => {
  await app.open()
  await toReview(page, ['Ana', 'Ben', 'Chloe'])
  await toResults(page, [['Ana'], ['Ben'], ['Chloe'], ['Ana']])
  for (let i = 0; i < 3; i++) await page.goBack()
  await expect(page).toHaveURL(/step=people/)
  await page.getByRole('button', { name: /^Remove Ben/ }).click()
  for (let i = 0; i < 3; i++) await page.goForward()
  await expect(page).toHaveURL(/step=assign/)
  await expect(page.getByRole('button', { name: '1 left to assign' })).toBeVisible()
  await expect(chip(page, 'Nasi Goreng Special', 'Ana')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(page, 'Iced Lemon Tea', 'Chloe')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(page, 'Iced Lemon Tea', 'Ana')).toHaveAttribute('aria-pressed', 'false')
  await expect(chip(page, 'Chicken Satay', 'Chloe')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByText('Ben', { exact: true })).toHaveCount(0)
})

const other = { items: [{ name: 'Fish Soup', quantity: 1, price: 30 }], tax: 0, total: 30 }

test('a late reply after a new photo changes nothing', async ({ page, app }) => {
  app.replyWith({ delayMs: 2000 }, { receipt: other })
  await app.open()
  await choosePhoto(page, 'Choose a photo')
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await expect.poll(() => app.parseCalls()).toBe(1)
  await page.goBack()
  await choosePhoto(page, 'Take another photo')
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await addPeople(page, ['Ana'])
  await expect.poll(() => app.parseCalls()).toBe(2)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page.getByText('Fish Soup')).toBeVisible()
  await page.waitForTimeout(2500) // the old reply arrives in this time
  await expect(page.getByText('Fish Soup')).toBeVisible()
  await expect(page.getByText('Nasi Goreng Special')).toHaveCount(0)
})

test('Forward after a new photo stops at the Photo page', async ({ page, app }) => {
  await app.open()
  await choosePhoto(page, 'Choose a photo')
  await page.getByRole('button', { name: 'Use this photo' }).click()
  // Without this wait, Back can run before the People page opens.
  await expect(page.getByRole('button', { name: 'Check the items' })).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await page.goBack()
  await choosePhoto(page, 'Take another photo')
  await page.getByRole('dialog').getByRole('button', { name: 'Start a new bill' }).click()
  await page.goForward()
  await expect(page).toHaveURL(/step=photo/)
})

test('a reload goes to the start page', async ({ page, app }) => {
  page.on('dialog', (dialog) => dialog.accept())
  await app.open()
  await toReview(page, ['Ana'])
  await page.reload()
  await expect(page).toHaveURL(/^[^?]*$/)
  await expect(page.getByText('Take a photo', { exact: true })).toBeVisible()
  await expect(page.getByText('Continue your bill')).toHaveCount(0)
})

test('Back after "Split another bill" does not open the old bill', async ({ page, app, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await app.open()
  await toReview(page, ['Ana', 'Ben'])
  await toResults(page, ALL)
  // After a share, the app does not ask before it starts again.
  await page.getByRole('button', { name: 'Copy the text' }).click()
  await page.getByRole('button', { name: 'Split another bill' }).click()
  await expect(page).toHaveURL(/^[^?]*$/)
  await page.goBack()
  await expect(page).toHaveURL(/^[^?]*$/)
  await expect(page.getByText('Continue your bill')).toHaveCount(0)
})

test('manual entry asks first when a bill exists', async ({ page, app }) => {
  await app.open()
  await toReview(page, ['Ana'])
  for (let i = 0; i < 3; i++) await page.goBack()
  await expect(page.getByText('Continue your bill')).toBeVisible()
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Start a new bill?')
  await expect(dialog).toContainText('Your items go away. The names stay.')
  await page.keyboard.press('Escape')
  await expect(page.getByText('Continue your bill')).toBeVisible()
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await dialog.getByRole('button', { name: 'Start a new bill' }).click()
  await expect(page).toHaveURL(/step=people/)
  await expect(page.getByLabel('Name of person 1')).toHaveValue('Ana')
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page.getByText('Nasi Goreng Special')).toHaveCount(0)
})

/** Reloads the page, and expects the leave warning first. */
async function expectLeaveWarning(page: Page) {
  const warning = page.waitForEvent('dialog', { timeout: 5000 })
  // A reload runs `beforeunload`. A closed page breaks the cleanup of the fixture.
  const reload = page.reload()
  const dialog = await warning
  expect(dialog.type()).toBe('beforeunload')
  await dialog.accept()
  await reload
}

test('the browser warns when a bill with items is open', async ({ page, app }) => {
  await app.open()
  await toReview(page, ['Ana'])
  await expectLeaveWarning(page)
})

test('the browser does not warn after Results', async ({ page, app }) => {
  let warned = false
  page.on('dialog', (dialog) => { warned = true; return dialog.accept() })
  await app.open()
  await toReview(page, ['Ana', 'Ben'])
  await toResults(page, ALL)
  await page.reload()
  expect(warned).toBe(false)
})

test('the warning stays on the privacy page, with one listener', async ({ page, app }) => {
  // Counts each `beforeunload` listener that the page adds.
  await page.addInitScript(() => {
    const add = window.addEventListener.bind(window)
    const counted = window as unknown as { leaveListeners: number }
    counted.leaveListeners = 0
    window.addEventListener = (...args: Parameters<typeof add>) => {
      if (args[0] === 'beforeunload') counted.leaveListeners += 1
      add(...args)
    }
  })
  const listeners = () =>
    page.evaluate(() => (window as unknown as { leaveListeners: number }).leaveListeners)
  await app.open()
  await toReview(page, ['Ana'])
  await page.goBack()
  await page.goBack()
  await expect(page).toHaveURL(/step=photo/)
  const before = await listeners()
  await page.getByRole('link', { name: 'Privacy', exact: true }).click()
  await expect(page).toHaveURL(/\/privacy$/)
  await page.goBack()
  await expect(page).toHaveURL(/step=photo/)
  expect(await listeners()).toBe(before)
  await page.goForward()
  await expect(page).toHaveURL(/\/privacy$/)

  await expectLeaveWarning(page)
})

test('Back leaves no second start entry when the start URL has a query', async ({ app, page }) => {
  app.replyWith({ delayMs: 5_000 })
  await app.open('/?utm_source=chat')
  await choosePhoto(page, 'Choose a photo')
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await expect(page).toHaveURL(/step=people/)
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  // The Photo step is closed for manual entry, so the guard goes to the first entry.
  await page.goBack()
  await expect(page).toHaveURL('https://splitbill.wandana.dev/?utm_source=chat')
})
