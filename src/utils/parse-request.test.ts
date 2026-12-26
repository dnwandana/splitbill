import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { requestParse } from './parse-request.ts'
import type { Receipt } from '../types/receipt.ts'

const receipt: Receipt = {
  items: [{ name: 'Chicken Satay', quantity: 1, price: 38 }],
  tax: 3.8,
  total: 41.8
}
const photo = () => new Blob(['x'], { type: 'image/jpeg' })
const replyWith = (t: TestContext, reply: Response) =>
  t.mock.method(globalThis, 'fetch', async () => reply)

test('posts the photo in the form field receipt', async (t) => {
  const fetchMock = replyWith(t, Response.json({ data: { receipt } }))
  const { signal } = new AbortController()

  assert.deepEqual(await requestParse(photo(), signal), receipt)

  const [url, init] = fetchMock.mock.calls[0]!.arguments as unknown as [string, RequestInit]
  assert.equal(url, '/api/parse')
  assert.equal(init.method, 'POST')
  assert.equal(init.signal, signal)
  const sent = (init.body as FormData).get('receipt')
  assert.ok(sent instanceof File)
  assert.equal(sent.name, 'receipt.jpg')
})

test('an error status rejects with this status', async (t) => {
  replyWith(t, new Response('{}', { status: 422 }))
  await assert.rejects(requestParse(photo(), new AbortController().signal), { status: 422 })
})

test('a reply that is not JSON rejects with its status, not as a network failure', async (t) => {
  replyWith(t, new Response('<html>', { status: 200 }))
  await assert.rejects(requestParse(photo(), new AbortController().signal), { status: 200 })
})

test('a JSON reply with no receipt rejects with its status', async (t) => {
  replyWith(t, Response.json({ data: {} }))
  await assert.rejects(requestParse(photo(), new AbortController().signal), { status: 200 })
})
