import { expect, samplePhoto, sampleReceipt, test } from './fixtures'

const probe = { type: 'event', payload: { name: 'probe' } }
const post = async (url: string) => {
  const body = JSON.stringify({ type: 'event', payload: { name: 'probe' } })
  const response = await fetch(url, { method: 'POST', body })
  return { status: response.status, body: await response.json() }
}

test('the real build opens under the production origin', async ({ app, page }) => {
  await app.open()
  await expect(page).toHaveURL('https://splitbill.wandana.dev/')
  await expect(page.getByRole('heading').first()).toBeVisible()
  expect(app.cspViolations).toEqual([])
})

test('/api/parse gives the false replies in order, and the last one repeats', async ({ app, page }) => {
  await app.open()
  expect(await page.evaluate(post, '/api/parse')).toEqual({ status: 200, body: { message: 'OK', data: { receipt: sampleReceipt } } })
  app.replyWith({ status: 503 }, { receipt: { ...sampleReceipt, tax: 0 } })
  expect((await page.evaluate(post, '/api/parse')).status).toBe(503)
  expect((await page.evaluate(post, '/api/parse')).body.data.receipt.tax).toBe(0)
  expect((await page.evaluate(post, '/api/parse')).body.data.receipt.tax).toBe(0)
  expect(app.parseCalls()).toBe(4)
  app.replyWith({ abort: true })
  await expect(page.evaluate(post, '/api/parse')).rejects.toThrow()
})

test('a send to Umami is recorded and never leaves the browser', async ({ app, page }) => {
  await app.open()
  await page.evaluate(post, 'https://gateway.umami.is/api/send')
  expect(app.umami).toContainEqual(probe)
})

test('each other host is blocked and recorded', async ({ app, page }) => {
  await expect(page.goto('https://example.org/')).rejects.toThrow()
  expect(app.blockedHosts).toContain('example.org')
})

test('the sample receipt adds up, and the browser reads the sample photo', async ({ app, page }) => {
  const items = sampleReceipt.items.reduce((sum, item) => sum + item.quantity * item.price, 0)
  expect(items + sampleReceipt.tax).toBeCloseTo(sampleReceipt.total, 5)
  await app.open()
  const width = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    return (await createImageBitmap(new Blob([bytes], { type: 'image/png' }))).width
  }, samplePhoto.buffer.toString('base64'))
  expect(width).toBe(48)
})
