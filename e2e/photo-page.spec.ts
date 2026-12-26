import type { Page } from '@playwright/test'
import { test, expect, samplePhoto } from './fixtures'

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
