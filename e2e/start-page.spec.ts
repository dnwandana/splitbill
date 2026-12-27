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
    'SplitBill counts a visit only after a "Yes", and never your names, items, or amounts.'
  )
  await expect(
    main.getByRole('link', { name: 'Privacy and switch', exact: true })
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
  expect(html).toContain(
    'SplitBill counts a visit only after a &quot;Yes&quot;, and never your names, items, or amounts.'
  )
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

const NOTICE =
  'SplitBill counts a visit only after a "Yes", and never your names, items, or amounts.'

test('the end line holds the notice and the theme select, outside the receipt', async ({
  app,
  page
}) => {
  await app.open('/')
  const main = page.getByRole('main')
  const paper = page.getByTestId('paper')
  const notice = main.getByText(NOTICE)
  const link = main.getByRole('link', { name: 'Privacy and switch', exact: true })
  const theme = main.getByRole('combobox', { name: 'Color theme' })

  await expect(paper).toHaveCount(1)
  await expect(paper.locator('..')).not.toContainText('SplitBill counts a visit')
  await expect(notice).toContainText('Privacy and switch')
  await expect(theme).toBeEnabled()
  await expect(theme).toHaveValue('system')

  // The body font, 13 px or more, and no rotation.
  await expect(notice).toHaveCSS('font-family', /Satoshi/)
  await expect(notice).not.toHaveCSS('font-family', /JetBrains/)
  const flat = await notice.evaluate((node) => {
    let isFlat = true
    for (let el: Element | null = node; el; el = el.parentElement) {
      if (getComputedStyle(el).transform !== 'none') isFlat = false
    }
    return { isFlat, size: Number.parseFloat(getComputedStyle(node).fontSize) }
  })
  expect(flat.isFlat).toBe(true)
  expect(flat.size).toBeGreaterThanOrEqual(13)

  const paperBox = (await paper.boundingBox())!
  const noticeBox = (await notice.boundingBox())!
  const linkBox = (await link.boundingBox())!
  const themeBox = (await theme.boundingBox())!
  expect(linkBox.height).toBeGreaterThanOrEqual(44)
  expect(themeBox.height).toBeGreaterThanOrEqual(44)
  // The line is below the scene.
  expect(noticeBox.y).toBeGreaterThanOrEqual(paperBox.y + paperBox.height)

  if (page.viewportSize()!.width >= 1024) {
    // At 1280 x 800 the notice and its link are in the window with no scroll.
    await expect(notice).toBeInViewport({ ratio: 1 })
    await expect(link).toBeInViewport({ ratio: 1 })
    await expect(theme).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    // The notice is at the left and the select is at the right, on one line.
    expect(themeBox.x).toBeGreaterThanOrEqual(noticeBox.x + noticeBox.width)
    expect(themeBox.y).toBeLessThan(linkBox.y + linkBox.height)
    expect(themeBox.y + themeBox.height).toBeGreaterThan(linkBox.y)
  } else {
    // The select is below the notice, and the link target does not cover it.
    expect(themeBox.y).toBeGreaterThanOrEqual(linkBox.y + linkBox.height - 1)
    expect(Math.abs(themeBox.x - noticeBox.x)).toBeLessThanOrEqual(1)
  }
})

test('the currency select and the theme select have one width', async ({
  app,
  page
}) => {
  await app.open('/')
  const currency = page.getByRole('combobox', { name: 'Currency' })
  const theme = page.getByRole('combobox', { name: 'Color theme' })
  // The longest label.
  await currency.selectOption({ label: 'South African Rand (ZAR)' })
  const width = async (select: typeof currency) =>
    (await select.boundingBox())!.width
  const scroll = () =>
    page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth
    ])

  if (page.viewportSize()!.width >= 1024) {
    expect(Math.abs((await width(currency)) - 256)).toBeLessThanOrEqual(1)
  } else {
    // The top row of a 360 px phone is too narrow for 16rem.
    expect(await width(currency)).toBeLessThanOrEqual(257)
  }
  expect(Math.abs((await width(theme)) - 256)).toBeLessThanOrEqual(1)
  expect((await currency.boundingBox())!.height).toBe(44)
  expect((await theme.boundingBox())!.height).toBe(44)

  for (const size of [360, 768, 1023, 1024]) {
    await page.setViewportSize({ width: size, height: 740 })
    const [content, view] = await scroll()
    expect(content, `${size} px`).toBeLessThanOrEqual(view!)
  }
})

test('on a 360 × 740 phone, the end line is after the example and the actions stay in the window', async ({
  app,
  page
}) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await app.open('/')
  const byHand = page.getByRole('button', { name: 'Enter the items by hand' })
  await expect(byHand).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => window.scrollY)).toBe(0)

  // The order is copy, buttons, example, end line.
  const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!
  const action = (await byHand.boundingBox())!
  const paper = (await page.getByTestId('paper').boundingBox())!
  const notice = (await page.getByRole('main').getByText(NOTICE).boundingBox())!
  expect(action.y + action.height).toBeLessThanOrEqual(740)
  expect(title.y).toBeLessThan(action.y)
  expect(action.y).toBeLessThan(paper.y)
  expect(notice.y).toBeGreaterThanOrEqual(paper.y + paper.height)
})
