import { test, expect } from './fixtures'
import { addPeople, openPeople } from './walk'

test.use({ viewport: { width: 360, height: 740 } })

test('adds, renames, and removes names', async ({ app, page }) => {
  await openPeople(app, page)
  const field = page.getByLabel('Add a name')
  await addPeople(page, ['Ana', 'Ben'])
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('')
  await expect(page.getByText('2 people', { exact: true })).toBeVisible()

  await addPeople(page, ['Ana'])
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText('This name is in the list already.')).toBeVisible()
  await addPeople(page, ['x'.repeat(41)])
  await expect(page.getByText('A name can have 40 characters or fewer.')).toBeVisible()

  const second = page.getByLabel('Name of person 2')
  await second.fill('Chloe')
  await second.press('Enter')
  await expect(page.getByRole('button', { name: 'Remove Chloe' })).toBeVisible()
  await second.fill('')
  await second.press('Enter')
  await expect(second).toHaveAttribute('aria-invalid', 'true')
  await second.fill('Chloe')

  await page.getByRole('button', { name: 'Remove Ana' }).click()
  await expect(page.getByRole('button', { name: 'Remove Chloe' })).toBeFocused()
  await page.getByRole('button', { name: 'Remove Chloe' }).click()
  await expect(field).toBeFocused()
})

test('changes from cards to two columns at 5 people', async ({ app, page }) => {
  await openPeople(app, page)
  const top = async (n: number) => (await page.getByLabel(`Name of person ${n}`).boundingBox())!.y
  await addPeople(page, ['Ana', 'Ben', 'Chloe', 'Dewi'])
  expect(await top(2)).toBeGreaterThan(await top(1))
  await addPeople(page, ['Eko'])
  await expect(page.getByLabel('Name of person 5')).toBeVisible()
  expect(await top(2)).toBe(await top(1))
})

test('fifth field expands in place and removal returns focus', async ({ app, page }) => {
  await openPeople(app, page)
  await addPeople(page, ['Ana', 'Ben', 'Cy', 'Dee', 'E'.repeat(40)])
  const fifth = page.getByLabel('Name of person 5', { exact: true })
  const width = async () => (await fifth.boundingBox())!.width
  const small = await width()
  await fifth.focus()
  await expect.poll(width).toBeGreaterThan(small)
  await fifth.fill('Eva')
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(fifth).toBeFocused()
  await expect(fifth).toHaveValue('Eva')
  await fifth.press('Enter')
  await page.getByRole('button', { name: 'Remove Eva' }).click()
  await expect(page.getByRole('button', { name: 'Remove Dee' })).toBeFocused()
})

test('shows the time, and stays at 95%', async ({ app, page }) => {
  app.replyWith({ delayMs: 8000 })
  await page.clock.install()
  await openPeople(app, page)
  await expect(page.getByText(/Reading the receipt, \d+ s\. It takes up to 30 s\./)).toBeVisible()
  await page.clock.fastForward(40_000)
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '95')
})

test('the main button says what is missing', async ({ app, page }) => {
  app.replyWith({ delayMs: 4000 })
  await openPeople(app, page)
  const main = page.getByRole('button', { name: 'Check the items' })
  await main.click()
  await expect(page.getByText('Add one name or more.')).toBeVisible()
  await expect(page.getByLabel('Add a name')).toBeFocused()
  await addPeople(page, ['Ana'])
  await main.click()
  await expect(page.getByText('The receipt is not ready. Wait, or enter the items by hand.')).toBeAttached()
  await expect(page).toHaveURL(/step=people/)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await main.click()
  await expect(page).toHaveURL(/step=review/)
})

test('manual entry is available during the parse', async ({ app, page }) => {
  app.replyWith({ delayMs: 10_000 })
  await openPeople(app, page)
  await addPeople(page, ['Ana'])
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await expect(page.getByLabel('Name of person 1')).toHaveValue('Ana')
  await expect(page.getByLabel('Add a name')).toBeFocused()
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page).toHaveURL(/step=review/)
})

test('"Check the items" also adds a name that is only typed', async ({ app, page }) => {
  await openPeople(app, page)
  await addPeople(page, ['Ana'])
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await page.getByLabel('Add a name').fill('Ben')
  await page.getByRole('button', { name: 'Check the items' }).click()
  await expect(page).toHaveURL(/step=review/)
  await page.goBack()
  await expect(page.getByLabel('Name of person 2')).toHaveValue('Ben')
})

test('a name that is typed but not added stays after Back', async ({ app, page }) => {
  await openPeople(app, page)
  await page.getByLabel('Add a name').fill('Ben')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/step=photo/)
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await expect(page.getByLabel('Add a name')).toHaveValue('Ben')
})

test('one click removes a name in either column', async ({ app, page }) => {
  await openPeople(app, page)
  await addPeople(page, ['Ana', 'Ben', 'Chloe', 'Dewi', 'Eko', 'Fay'])
  for (const name of ['Ana', 'Chloe']) {
    const remove = page.getByRole('button', { name: 'Remove ' + name })
    await remove.click()
    await expect(remove).toHaveCount(0)
  }
})

test('at 1280 px the form is above the list, in one centered column', async ({ app, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openPeople(app, page)
  await addPeople(page, ['Ana', 'Ben', 'Chloe'])
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  const field = (await page.getByLabel('Add a name').boundingBox())!
  const paper = (await page.getByTestId('paper').boundingBox())!
  const main = (await page.getByRole('button', { name: 'Check the items' }).boundingBox())!
  expect(field.y + field.height).toBeLessThanOrEqual(paper.y)
  expect(Math.abs(field.x - paper.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(main.x - paper.x)).toBeLessThanOrEqual(1)
  // 40rem is 640 px.
  expect(Math.abs(paper.width - 640)).toBeLessThanOrEqual(1)
  const center = await page.evaluate(() => document.documentElement.clientWidth / 2)
  expect(Math.abs(paper.x + paper.width / 2 - center)).toBeLessThanOrEqual(1)
})

test('at 1280 px the title is centered, and its box is as wide as its text', async ({ app, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openPeople(app, page)
  const title = page.getByRole('heading', { level: 1, name: 'Who is at the table?' })
  await expect(title).toBeFocused()
  const [box, text, center] = await title.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const inner = range.getBoundingClientRect()
    const outer = el.getBoundingClientRect()
    return [
      { x: outer.x, width: outer.width },
      { x: inner.x, width: inner.width },
      document.documentElement.clientWidth / 2
    ] as const
  })
  expect(Math.abs(box.width - text.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(box.x + box.width / 2 - center)).toBeLessThanOrEqual(1)
})
