import { Buffer } from 'node:buffer'
import type { Page } from '@playwright/test'
import { test, expect, samplePhoto } from './fixtures'

const camera = (page: Page) => page.getByLabel('Take a photo', { exact: true })
const files = (page: Page) => page.getByLabel('Choose a photo', { exact: true })
const question = (page: Page) => page.getByRole('dialog', { name: 'Start a new bill?' })

async function startByHand(page: Page) {
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await expect(page).toHaveURL(/\?step=people$/)
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Continue your bill' })).toBeVisible()
}

test('only the preferred picker is filled', async ({ app, page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await app.open()
  for (const width of [360, 1023, 1024, 1280]) {
    await page.setViewportSize({ width, height: 740 })
    const labels = ['Take a photo', 'Choose a photo'].map((text) => page.getByText(text, { exact: true }))
    if (width >= 1024) labels.reverse()
    await expect(labels[0]!).toHaveCSS('background-color', 'rgb(180, 56, 25)')
    await expect(labels[1]!).not.toHaveCSS('background-color', 'rgb(180, 56, 25)')
    await expect(page.getByRole('button', { name: 'Enter the items by hand' })).toBeInViewport()
  }
})

test('the inputs have the correct types, and only one opens the camera', async ({ app, page }) => {
  await app.open('/')
  await expect(camera(page)).toHaveAttribute('capture', 'environment')
  await expect(files(page)).not.toHaveAttribute('capture', /.*/)
  for (const input of [camera(page), files(page)]) {
    await expect(input).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp')
  }
})

test('a chosen photo opens the Photo step with no question', async ({ app, page }) => {
  await app.open('/')
  await files(page).setInputFiles(samplePhoto)
  await expect(page).toHaveURL(/\?step=photo$/)
  // A send comes only after the photo gets smaller, so give it time.
  await page.waitForTimeout(500)
  expect(app.parseCalls()).toBe(0)
})

test('a wrong file shows a message and stays on the page', async ({ app, page }) => {
  await app.open('/')
  await files(page).setInputFiles({ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') })
  await expect(page.getByRole('alert')).toContainText('Choose a JPEG, PNG, or WebP photo.')
  await expect(page).toHaveURL(/\/$/)
})

test('a photo asks first when a bill exists, and the same file works again', async ({ app, page }) => {
  await app.open('/')
  await startByHand(page)
  await files(page).setInputFiles(samplePhoto)
  await expect(question(page)).toContainText('Your items go away. The names stay.')
  await question(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(question(page)).toBeHidden()
  await expect(page).toHaveURL(/\/$/)
  await files(page).setInputFiles(samplePhoto)
  await question(page).getByRole('button', { name: 'Start a new bill' }).click()
  await expect(page).toHaveURL(/\?step=photo$/)
})

test('manual entry asks first when a bill exists', async ({ app, page }) => {
  await app.open('/')
  await startByHand(page)
  await page.getByRole('button', { name: 'Enter the items by hand' }).click()
  await question(page).getByRole('button', { name: 'Start a new bill' }).click()
  await expect(page).toHaveURL(/\?step=people$/)
})

test('a photo dropped on the page opens the Photo step', async ({ app, page }) => {
  await app.open('/')
  const transfer = await page.evaluateHandle((base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const data = new DataTransfer()
    data.items.add(new File([bytes], 'receipt.png', { type: 'image/png' }))
    return data
  }, samplePhoto.buffer.toString('base64'))
  await page.locator('#main-content').dispatchEvent('drop', { dataTransfer: transfer })
  await expect(page).toHaveURL(/\?step=photo$/)
})

test('a file selected before hydration is read on mount', async ({ app, page }) => {
  const gate = Promise.withResolvers<undefined>()
  // The newest route runs first. `fallback` gives the request to the route of the fixture.
  await page.route('**/_nuxt/**/*.js', async (route) => {
    await gate.promise
    await route.fallback()
  })
  const opened = app.open('/')
  await files(page).setInputFiles(samplePhoto)
  gate.resolve(undefined)
  await opened
  await expect(page).toHaveURL(/\?step=photo$/)
})

test('a file dropped outside the drop area does not open in the browser', async ({ app, page }) => {
  await app.open('/')
  const isStopped = await page.evaluate(() => {
    const send = (type: string, dataTransfer: DataTransfer) =>
      !document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }))
    const file = new DataTransfer()
    file.items.add(new File(['x'], 'receipt.png', { type: 'image/png' }))
    const text = new DataTransfer()
    text.setData('text/plain', 'Ana')
    return { over: send('dragover', file), drop: send('drop', file), text: send('drop', text) }
  })
  // Users can still drop text into a name field.
  expect(isStopped).toEqual({ over: true, drop: true, text: false })
})

test('only the focused file input highlights its label', async ({ app, page }) => {
  await app.open()
  await page.keyboard.press('Tab')
  await camera(page).focus()
  const take = page.getByText('Take a photo', { exact: true })
  const choose = page.getByText('Choose a photo', { exact: true })
  await expect(take).toHaveCSS('outline-style', 'solid')
  await expect(take).toHaveCSS('outline-width', '2px')
  await expect(choose).toHaveCSS('outline-style', 'none')
  await expect(choose).toHaveCSS('box-shadow', 'none')
  await page.keyboard.press('Tab')
  await expect(files(page)).toBeFocused()
  await expect(choose).toHaveCSS('outline-style', 'solid')
  await expect(choose).toHaveCSS('outline-width', '2px')
  await expect(take).toHaveCSS('outline-style', 'none')
  await expect(take).toHaveCSS('box-shadow', 'none')
})
