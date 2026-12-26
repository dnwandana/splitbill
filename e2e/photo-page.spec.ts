import type { Page } from '@playwright/test'
import { test, expect, samplePhoto } from './fixtures'
import { box } from './frame'

const TITLE = 'Can you read each line?'

async function openPhoto(page: Page) {
  await page.getByLabel('Choose a photo', { exact: true }).setInputFiles(samplePhoto)
  await expect(page).toHaveURL(/\?step=photo$/)
}

test('the page shows the photo, the text about OpenRouter, and the step', async ({ app, page }) => {
  await app.open('/')
  await openPhoto(page)
  const main = page.locator('main#main-content')
  await expect(main.getByRole('heading', { level: 1, name: TITLE })).toBeFocused()
  await expect(main).toContainText('Step 1 of 5')
  await expect(main).toContainText(
    'When you continue, SplitBill sends the photo to OpenRouter, and an AI model reads it. SplitBill does not keep the photo.'
  )
  await expect(main.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
  const image = main.getByRole('img', { name: 'The photo of your receipt' })
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  expect(app.parseCalls()).toBe(0)
  expect(app.cspViolations).toEqual([])
})

test('Back opens the start page, at the top', async ({ app, page }) => {
  await app.open('/')
  await openPhoto(page)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('button', { name: 'Continue your bill' })).toBeVisible()
})

test('"Use this photo" sends the same photo one time', async ({ app, page }) => {
  await app.open('/')
  await openPhoto(page)
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await expect(page).toHaveURL(/\?step=people$/)
  await expect.poll(() => app.parseCalls()).toBe(1)
  await page.goBack()
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await expect(page).toHaveURL(/\?step=people$/)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  // A second send comes only after the photo gets smaller, so give it time.
  await page.waitForTimeout(500)
  expect(app.parseCalls()).toBe(1)
})

test('only a smaller JPEG goes out, never the original file', async ({ app, page }) => {
  await page.addInitScript(() => {
    const send = window.fetch
    window.fetch = async (input, init) => {
      if (init?.body instanceof FormData) {
        const file = init.body.get('receipt') as File
        const { width, height } = await createImageBitmap(file)
        Object.assign(window, { sentPhoto: { name: file.name, type: file.type, width, height } })
      }
      return send(input, init)
    }
  })
  await app.open('/')
  const large = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(3000, 6000)
    canvas.getContext('2d')!.fillRect(0, 0, 10, 10)
    const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())
    return Array.from(bytes)
  })
  await page
    .getByLabel('Choose a photo', { exact: true })
    .setInputFiles({ name: 'private-name.png', mimeType: 'image/png', buffer: Buffer.from(large) })
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await expect.poll(() => app.parseCalls()).toBe(1)
  const sent = await page.evaluate(
    () => (window as unknown as { sentPhoto: { name: string; type: string; width: number; height: number } }).sentPhoto
  )
  expect(sent).toMatchObject({ name: 'receipt.jpg', type: 'image/jpeg' })
  expect(sent.width * sent.height).toBeLessThanOrEqual(4_000_000)
  expect(sent.height / sent.width).toBeCloseTo(2, 1)
})

test('the bottom area never covers a text field', async ({ app, page }) => {
  await app.open('/')
  await openPhoto(page)
  const area = page.getByTestId('bottom-area')
  const position = () => area.evaluate((el) => getComputedStyle(el).position)
  const padding = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0)
  expect(await position()).toBe('sticky')
  const height = (await area.boundingBox())!.height
  await expect.poll(padding).toBeGreaterThanOrEqual(Math.floor(height))
  await page.evaluate(() => {
    const field = document.createElement('input')
    document.querySelector('#main-content')!.append(field)
    field.focus()
  })
  await expect.poll(position).toBe('static')
  await expect.poll(padding).toBe(0)
  await page.getByRole('heading', { level: 1 }).focus()
  await expect.poll(position).toBe('sticky')
  await page.setViewportSize({ width: 700, height: 360 })
  await expect.poll(position).toBe('static')
})

test('"Take another photo" has a visible edge', async ({ app, page }) => {
  await app.open('/')
  await openPhoto(page)
  const edge = await page
    .locator('label', { hasText: 'Take another photo' })
    .evaluate((el) => getComputedStyle(el).borderTopColor)
  // A class that hides the edge gives a color with no opacity.
  expect(edge).not.toMatch(/^(transparent|rgba\(.*, 0\))$/)
})

test('the sent photo has no location data', async ({ app, page }) => {
  await page.addInitScript(() => {
    const send = window.fetch
    window.fetch = async (input, init) => {
      if (init?.body instanceof FormData) {
        const bytes = new Uint8Array(await (init.body.get('receipt') as File).arrayBuffer())
        Object.assign(window, { sentText: new TextDecoder('latin1').decode(bytes) })
      }
      return send(input, init)
    }
  })
  await app.open('/')
  const jpeg = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(40, 60)
    canvas.getContext('2d')!.fillRect(0, 0, 10, 10)
    return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg' })).arrayBuffer()))
  })
  // Insert an APP1 segment after the start marker as a phone camera would.
  const data = Buffer.from('Exif\0\0GPS-SECRET-PLACE', 'latin1')
  const head = Buffer.from([0xff, 0xe1, 0, data.length + 2])
  const buffer = Buffer.concat([Buffer.from(jpeg.slice(0, 2)), head, data, Buffer.from(jpeg.slice(2))])
  await page
    .getByLabel('Choose a photo', { exact: true })
    .setInputFiles({ name: 'camera.jpg', mimeType: 'image/jpeg', buffer })
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await expect.poll(() => app.parseCalls()).toBe(1)
  const sent = await page.evaluate(() => (window as unknown as { sentText: string }).sentText)
  expect(sent.length).toBeGreaterThan(100)
  expect(sent).not.toContain('GPS-SECRET')
  expect(sent).not.toContain('Exif')
})

test('enlargement stays local and returns keyboard focus', async ({ app, page }) => {
  await app.open()
  await openPhoto(page)
  const preview = page.getByRole('img', { name: 'The photo of your receipt' })
  await expect(preview).toBeVisible()
  const box = (await preview.boundingBox())!
  expect(box.height).toBeLessThan(page.viewportSize()!.height)
  const trigger = page.getByRole('button', { name: 'Enlarge photo' })
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'The receipt' })
  const region = dialog.getByRole('region', { name: 'Enlarged receipt' })
  await expect(region).toBeVisible()
  await expect
    .poll(async () => (await dialog.getByRole('img').boundingBox())?.width)
    .toBeGreaterThan(box.width)
  await region.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(region).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(trigger).toBeFocused()
  expect(app.parseCalls()).toBe(0)
})

const NOTICE = 'When you continue, SplitBill sends the photo to OpenRouter'
const PREVIEW = 'The photo of your receipt'

/** Waits until the page shows the photo, so the layout is final. */
async function photoShown(page: Page, width = 48) {
  const image = page.getByRole('img', { name: PREVIEW })
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(width)
  return image
}

/** Gives the picker a PNG of the given size and opens the Photo step. */
async function openPhotoOfSize(page: Page, width: number, height: number) {
  const bytes = await page.evaluate(async ([w, h]) => {
    const canvas = new OffscreenCanvas(w, h)
    canvas.getContext('2d')!.fillRect(0, 0, 10, 10)
    return Array.from(new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()))
  }, [width, height] as const)
  await page
    .getByLabel('Choose a photo', { exact: true })
    .setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: Buffer.from(bytes) })
  await expect(page).toHaveURL(/\?step=photo$/)
}

test('at 1280 px the buttons are beside the photo and below the notice', async ({ app, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await app.open('/')
  // The photo must be larger than the height limit, as a photo of a camera is.
  await openPhotoOfSize(page, 1200, 1600)
  const photo = await box(await photoShown(page, 1200))
  const notice = await box(page.locator('main').getByText(NOTICE))
  const use = await box(page.getByRole('button', { name: 'Use this photo' }))
  const again = await box(page.locator('label', { hasText: 'Take another photo' }))
  // The box of the image is the visible image. The ratio of the photo is 0.75.
  expect(photo.width / photo.height).toBeCloseTo(0.75, 1)
  for (const button of [use, again]) {
    expect(button.x).toBeGreaterThanOrEqual(photo.x + photo.width)
    expect(button.y).toBeGreaterThanOrEqual(notice.y + notice.height)
    expect(button.y + button.height).toBeLessThanOrEqual(photo.y + photo.height)
    expect(button.y + button.height).toBeLessThanOrEqual(800)
  }
  // The text of "Enlarge photo" starts at the left edge of the image, directly below it.
  const enlarge = page.getByRole('button', { name: 'Enlarge photo' })
  const text = await enlarge.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    return range.getBoundingClientRect().x
  })
  expect(Math.abs(text - photo.x)).toBeLessThanOrEqual(1)
  const trigger = await box(enlarge)
  expect(trigger.y).toBeGreaterThanOrEqual(photo.y + photo.height - 1)
  expect(trigger.y + trigger.height).toBeLessThanOrEqual(800)
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('the notice is plain text, in the window, and clear of the bottom area', async ({ app, page }) => {
  await app.open('/')
  await openPhoto(page)
  await photoShown(page)
  const main = page.locator('main#main-content')
  // A paper holds only bill data.
  await expect(main.getByTestId('paper')).toHaveCount(0)
  const notice = main.getByText(NOTICE)
  await expect(notice).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => scrollY)).toBe(0)
  expect(await notice.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(13)
  const text = await box(notice)
  const area = await box(page.getByTestId('bottom-area'))
  const overlaps =
    text.x < area.x + area.width &&
    area.x < text.x + text.width &&
    text.y < area.y + area.height &&
    area.y < text.y + text.height
  expect(overlaps).toBe(false)
  // The notice is before the button in the DOM order.
  const isBefore = await notice.evaluate((el) => {
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Use this photo')!
    return Boolean(el.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING)
  })
  expect(isBefore).toBe(true)
})

for (const [shape, width, height] of [
  ['wide', 4096, 1000],
  ['tall', 1000, 4096]
] as const) {
  test(`a ${shape} photo gives no sideways scroll at 1,024 px`, async ({ app, page }) => {
    await page.setViewportSize({ width: 1024, height: 800 })
    await app.open('/')
    await openPhotoOfSize(page, width, height)
    const photo = await box(await photoShown(page, width))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    // The photo does not squeeze the text column. 28rem is 448 px.
    const hint = await box(page.getByText('A sharp photo gives correct prices.'))
    expect(hint.width).toBeGreaterThanOrEqual(447)
    expect(photo.x + photo.width).toBeLessThanOrEqual(hint.x)
    expect(photo.x).toBeGreaterThanOrEqual(18)
  })
}
