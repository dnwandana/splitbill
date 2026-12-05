import test from 'node:test'
import assert from 'node:assert/strict'
import type { H3Event } from 'h3'
import {
  createParseAdmission,
  refundParseAdmission
} from './parse-admission.ts'
import { MAX_FILE_BYTES, MAX_REQUEST_BYTES } from './parse-limits.ts'

const config = { perMin: 5, perHour: 20 }
const T = 10_000_000

function fakeEvent(headers: Record<string, string> = {}) {
  const resHeaders: Record<string, unknown> = {}
  const event = {
    node: {
      req: { headers, socket: { remoteAddress: '10.0.0.5' } },
      res: {
        setHeader(name: string, value: unknown) {
          resHeaders[name] = value
        }
      }
    },
    context: {}
  } as unknown as H3Event
  return { event, resHeaders }
}

function setup(
  overrides: { isCapacityFull?: () => boolean; trustProxy?: boolean } = {}
) {
  const store = new Map<string, number[]>()
  const clock = { t: T }
  const admit = createParseAdmission({
    store,
    config,
    trustProxy: overrides.trustProxy ?? false,
    isCapacityFull: overrides.isCapacityFull ?? (() => false),
    now: () => clock.t
  })
  return { store, clock, admit }
}

test('a declared size over MAX_REQUEST_BYTES gives 413 and uses no budget', () => {
  const { store, admit } = setup()
  const { event, resHeaders } = fakeEvent({
    'content-length': String(MAX_REQUEST_BYTES + 1)
  })
  assert.throws(() => admit(event), {
    statusCode: 413,
    statusMessage: 'Payload Too Large',
    message: 'File size cannot exceed 10MB'
  })
  assert.equal(store.size, 0)
  // else Node reads the full declared body on the kept-alive connection
  assert.equal(resHeaders.Connection, 'close')
})

test('the 413 comes before the 503', () => {
  const { admit } = setup({ isCapacityFull: () => true })
  const { event } = fakeEvent({
    'content-length': String(MAX_REQUEST_BYTES + 1)
  })
  assert.throws(() => admit(event), { statusCode: 413 })
})

test('refundParseAdmission gives back the budget of an admitted request', () => {
  const { store, admit } = setup()
  const { event } = fakeEvent()
  admit(event)
  assert.deepEqual(store.get('10.0.0.5'), [T])
  refundParseAdmission(event)
  assert.deepEqual(store.get('10.0.0.5'), [])
  // a second refund does nothing
  refundParseAdmission(event)
  assert.deepEqual(store.get('10.0.0.5'), [])
})

test('refundParseAdmission does nothing for a request that was not admitted', () => {
  const { event } = fakeEvent()
  assert.doesNotThrow(() => refundParseAdmission(event))
})

test('a full-size file with multipart overhead is not rejected', () => {
  const { store, admit } = setup()
  const { event } = fakeEvent({
    'content-length': String(MAX_FILE_BYTES + 2000)
  })
  assert.doesNotThrow(() => admit(event))
  assert.deepEqual(store.get('10.0.0.5'), [T])
})

test('the sixth request in a minute gives 429 with Retry-After', () => {
  const { clock, admit } = setup()
  for (let i = 0; i < 5; i++) {
    clock.t = T + i
    admit(fakeEvent().event)
  }
  clock.t = T + 5
  const { event, resHeaders } = fakeEvent()
  assert.throws(() => admit(event), {
    statusCode: 429,
    statusMessage: 'Too Many Requests',
    message: 'Too many requests — please wait a moment and try again'
  })
  assert.equal(resHeaders['Retry-After'], 60)
})

test('capacity full gives 503 with Retry-After: 5 and the store is unchanged', () => {
  const { store, admit } = setup({ isCapacityFull: () => true })
  const { event, resHeaders } = fakeEvent()
  assert.throws(() => admit(event), {
    statusCode: 503,
    statusMessage: 'Service Unavailable',
    message: 'The receipt service is busy — please try again in a few seconds'
  })
  assert.equal(String(resHeaders['Retry-After']), '5')
  assert.equal(store.size, 0)
})

test('trustProxy keys the limit on the last XFF entry', () => {
  const { store, admit } = setup({ trustProxy: true })
  admit(fakeEvent({ 'x-forwarded-for': '198.51.100.1, 203.0.113.9' }).event)
  admit(fakeEvent({ 'x-forwarded-for': '198.51.100.2, 203.0.113.9' }).event)
  assert.deepEqual([...store.keys()], ['203.0.113.9'])
  assert.equal(store.get('203.0.113.9')?.length, 2)
})

test('with more than 10k keys, two calls 30 s apart sweep once', () => {
  const { store, clock, admit } = setup()
  const fillStale = () => {
    for (let i = 0; i <= 10_000; i++) store.set(`stale-${i}`, [T - 3_600_001])
  }

  fillStale()
  admit(fakeEvent().event)
  assert.equal(store.has('stale-0'), false, 'first call sweeps')

  fillStale()
  clock.t = T + 30_000
  admit(fakeEvent().event)
  assert.equal(store.has('stale-0'), true, 'a call 30 s later does not sweep')

  clock.t = T + 60_000
  admit(fakeEvent().event)
  assert.equal(store.has('stale-0'), false, 'a call 60 s later sweeps again')
})
