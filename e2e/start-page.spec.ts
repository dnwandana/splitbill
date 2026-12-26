import { test, expect } from './fixtures'

const HEADING = 'Split the bill by item.'

test('the start page shows the example, the notice, and the actions', async ({
  app,
  page
}) => {
  await app.open('/')
  const main = page.getByRole('main')
  await expect(
    main.getByRole('heading', { level: 1, name: HEADING })
  ).toBeVisible()
  await expect(main).toContainText('Ben pays')
  await expect(main).toContainText(
    'This visit is counted, without cookies. Your names, items, and amounts are not.'
  )
  await expect(
    main.getByRole('link', { name: 'Privacy and off switch' })
  ).toHaveAttribute('href', '/privacy')
  await expect(page.getByRole('heading', { level: 1 })).not.toBeFocused()
  await expect(
    page.getByRole('button', { name: 'Continue your bill' })
  ).toHaveCount(0)
})

test('USD sample follows the action', async ({ app, page }) => {
  await app.open()
  await page.getByLabel('Currency').selectOption('JPY')
  const paper = page.getByTestId('paper')
  for (const s of [
    'Example · USD',
    '$90.00',
    '$45.00 each',
    '$38.00',
    'Ana pays',
    'Ben pays',
    '$83.00'
  ])
    await expect(paper).toContainText(s)
  const box = (await paper.boundingBox())!
  const action = (await page
    .getByText('Take a photo', { exact: true })
    .boundingBox())!
  if (page.viewportSize()!.width < 1024) {
    expect(action.y + action.height).toBeLessThanOrEqual(740)
    expect(action.y).toBeLessThan(box.y)
  } else expect(action.x + action.width).toBeLessThan(box.x)
})

test('the notice is in the HTML of the server', async ({ request }) => {
  const html = await (await request.get('http://127.0.0.1:3918/')).text()
  expect(html).toContain('This visit is counted, without cookies.')
})

test('the currency control uses the language of the browser', async ({
  app,
  page
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { get: () => ['ja-JP'] })
  })
  await app.open('/')
  await expect(page.getByRole('combobox', { name: 'Currency' })).toHaveValue(
    'JPY'
  )
})

test('manual entry opens People, and the start page then continues the bill', async ({
  app,
  page
}) => {
  await app.open('/')
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await expect(page).toHaveURL(/\?step=people$/)
  await page.goBack()
  await expect(
    page.getByRole('heading', { level: 1, name: HEADING })
  ).toBeFocused()
  await page.getByRole('button', { name: 'Continue your bill' }).click()
  await expect(page).toHaveURL(/\?step=people$/)
})

test('in a low window, the bottom area does not cover the page', async ({
  app,
  page
}) => {
  await page.setViewportSize({ width: 740, height: 360 })
  await app.open('/')
  const position = await page
    .getByTestId('bottom-area')
    .evaluate((el) => getComputedStyle(el).position)
  expect(position).toBe('static')
})
