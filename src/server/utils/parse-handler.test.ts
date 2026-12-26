import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import type { H3Error, H3Event } from 'h3'
import { createParseHandler } from './parse-handler.ts'
import { createParseInflight } from './parse-inflight.ts'
import { createParseAdmission } from './parse-admission.ts'

const BOUNDARY = 'b'
const RECEIPT_FORM =
  `--${BOUNDARY}\r\n` +
  'Content-Disposition: form-data; name="receipt"; filename="r.png"\r\n' +
  'Content-Type: image/png\r\n\r\n' +
  'PNGDATA\r\n' +
  `--${BOUNDARY}--\r\n`
const EMPTY_FORM = `--${BOUNDARY}--\r\n`

const COMPLETION = {
  choices: [
    {
      message: {
        content: JSON.stringify({
          items: [{ name: 'Pizza', quantity: 1, price: 18 }],
          tax: 2,
          total: 20
        })
      }
    }
  ]
}

// a fake h3 event with a finished request body and an open response
function fakeEvent(body: string) {
  const req = Object.assign(new PassThrough(), {
    headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` },
    method: 'POST',
    socket: { remoteAddress: '10.0.0.5' }
  })
  const resHeaders: Record<string, string> = {}
  const res = Object.assign(new EventEmitter(), {
    writableFinished: false,
    destroyed: false,
    setHeader(name: string, value: string | number) {
      resHeaders[name.toLowerCase()] = String(value)
    }
  })
  const event = {
    method: 'POST',
    context: {},
    node: { req, res }
  } as unknown as H3Event
  req.end(Buffer.from(body))
  return { event, res, resHeaders }
}

function setup() {
  const inflight = createParseInflight(1)
  const handler = createParseHandler({
    tryAcquire: () => inflight.tryAcquire(),
    release: () => inflight.release()
  })
  return { inflight, handler }
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })

test('returns the receipt, sends max_tokens, and releases the slot', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    jsonResponse(COMPLETION)
  )
  const { inflight, handler } = setup()
  const result = await handler(fakeEvent(RECEIPT_FORM).event)

  assert.equal(result.data.receipt.items[0]!.name, 'Pizza')
  assert.equal(inflight.active(), 0)
  assert.equal(fetchMock.mock.callCount(), 1)
  const init = fetchMock.mock.calls[0]!.arguments[1] as RequestInit
  const sent = JSON.parse(String(init.body))
  assert.equal(sent.max_tokens, 8192)
  assert.equal(
    sent.messages[1].content[1].image_url.url,
    `data:image/png;base64,${Buffer.from('PNGDATA').toString('base64')}`
  )
})

test('an empty form gives 400, calls no fetch, and releases the slot', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    jsonResponse(COMPLETION)
  )
  const { inflight, handler } = setup()
  await assert.rejects(handler(fakeEvent(EMPTY_FORM).event), {
    statusCode: 400,
    message: 'Missing form data'
  })
  assert.equal(fetchMock.mock.callCount(), 0)
  assert.equal(inflight.active(), 0)
})

test('a full slot gives 503, refunds the budget, and releases nothing', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    jsonResponse(COMPLETION)
  )
  const { inflight, handler } = setup()
  const store = new Map<string, number[]>()
  const admit = createParseAdmission({
    store,
    config: { perMin: 5, perHour: 20 },
    trustProxy: false,
    isCapacityFull: () => false,
    now: () => 1_000
  })
  const { event, resHeaders } = fakeEvent(RECEIPT_FORM)
  admit(event)
  assert.deepEqual(store.get('10.0.0.5'), [1_000])

  // another request takes the last slot after the admission peek
  assert.equal(inflight.tryAcquire(), true)
  await assert.rejects(handler(event), {
    statusCode: 503,
    message: 'The receipt service is busy — please try again in a few seconds'
  })
  assert.equal(resHeaders['retry-after'], '5')
  assert.deepEqual(store.get('10.0.0.5'), [])
  assert.equal(inflight.active(), 1)
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('an OpenRouter timeout gives 504 and logs nothing', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new DOMException('The operation timed out.', 'TimeoutError')
  })
  const errorLog = t.mock.method(console, 'error', () => {})
  const { inflight, handler } = setup()
  await assert.rejects(handler(fakeEvent(RECEIPT_FORM).event), {
    statusCode: 504,
    statusMessage: 'Gateway Timeout',
    message: 'The receipt service did not answer in time — please try again'
  })
  assert.equal(errorLog.mock.callCount(), 0)
  assert.equal(inflight.active(), 0)
})

test('a client that goes away during the fetch gives 400 and logs nothing', async (t) => {
  const { event, res } = fakeEvent(RECEIPT_FORM)
  t.mock.method(
    globalThis,
    'fetch',
    (_url: unknown, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener('abort', () =>
          reject(init.signal!.reason)
        )
        res.emit('close')
      })
  )
  const errorLog = t.mock.method(console, 'error', () => {})
  const { inflight, handler } = setup()
  await assert.rejects(handler(event), (err: H3Error) => {
    assert.equal(err.statusCode, 400)
    assert.equal(err.message, 'Client closed the request')
    return true
  })
  assert.equal(errorLog.mock.callCount(), 0)
  assert.equal(inflight.active(), 0)
})

test('a non-ok OpenRouter reply gives 502 and releases the slot', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    jsonResponse({ error: 'no' }, 401)
  )
  const { inflight, handler } = setup()
  await assert.rejects(handler(fakeEvent(RECEIPT_FORM).event), {
    statusCode: 502,
    message: 'Receipt service authentication error'
  })
  assert.equal(inflight.active(), 0)
})

test('an unexpected error gives 500 without its text and logs it once', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('secret detail')
  })
  const errorLog = t.mock.method(console, 'error', () => {})
  const { inflight, handler } = setup()
  await assert.rejects(handler(fakeEvent(RECEIPT_FORM).event), (err: H3Error) => {
    assert.equal(err.statusCode, 500)
    assert.equal(err.message, 'Internal server error')
    return true
  })
  assert.equal(errorLog.mock.callCount(), 1)
  assert.equal(inflight.active(), 0)
})

test('the request permits only providers that do not keep the photo', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    jsonResponse(COMPLETION)
  )
  const { handler } = setup()
  await handler(fakeEvent(RECEIPT_FORM).event)
  const init = fetchMock.mock.calls[0]!.arguments[1] as RequestInit
  assert.deepEqual(JSON.parse(String(init.body)).provider, {
    zdr: true,
    data_collection: 'deny'
  })
})

test('a reply with no items gives 422 and releases the slot', async (t) => {
  const content = JSON.stringify({ items: [], tax: 0, total: 0 })
  t.mock.method(globalThis, 'fetch', async () =>
    jsonResponse({ choices: [{ message: { content } }] })
  )
  const { inflight, handler } = setup()
  await assert.rejects(handler(fakeEvent(RECEIPT_FORM).event), {
    statusCode: 422
  })
  assert.equal(inflight.active(), 0)
})
