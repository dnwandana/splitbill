import test from 'node:test'
import assert from 'node:assert/strict'
import { H3Error, type H3Event } from 'h3'
import {
  createParseInflight,
  isParseCapacityFull,
  parseBusyError,
  releaseParseSlot,
  resolveMaxInflight,
  tryAcquireParseSlot
} from './parse-inflight.ts'

test('acquire succeeds up to the cap, then fails', () => {
  const inflight = createParseInflight(3)
  assert.equal(inflight.tryAcquire(), true)
  assert.equal(inflight.tryAcquire(), true)
  assert.equal(inflight.isFull(), false)
  assert.equal(inflight.tryAcquire(), true)
  assert.equal(inflight.isFull(), true)
  assert.equal(inflight.tryAcquire(), false)
  assert.equal(inflight.active(), 3)
})

test('release frees a slot', () => {
  const inflight = createParseInflight(3)
  for (let i = 0; i < 3; i++) inflight.tryAcquire()
  inflight.release()
  assert.equal(inflight.active(), 2)
  assert.equal(inflight.isFull(), false)
  assert.equal(inflight.tryAcquire(), true)
})

test('release never goes below 0', () => {
  const inflight = createParseInflight(3)
  inflight.release()
  inflight.release()
  assert.equal(inflight.active(), 0)
  assert.equal(inflight.tryAcquire(), true)
  assert.equal(inflight.active(), 1)
})

test('resolveMaxInflight: unset gives 3 with no warning', () => {
  const warnings: string[] = []
  assert.equal(resolveMaxInflight(undefined, (m) => warnings.push(m)), 3)
  assert.equal(resolveMaxInflight('', (m) => warnings.push(m)), 3)
  assert.equal(warnings.length, 0)
})

test('resolveMaxInflight: an invalid value gives 3 with one warning', () => {
  for (const raw of ['0', '-1', 'abc', '2.5']) {
    const warnings: string[] = []
    assert.equal(resolveMaxInflight(raw, (m) => warnings.push(m)), 3, raw)
    assert.equal(warnings.length, 1, raw)
    assert.match(warnings[0]!, /PARSE_MAX_INFLIGHT/)
  }
})

test('resolveMaxInflight: a valid integer is used', () => {
  const warnings: string[] = []
  assert.equal(resolveMaxInflight('4', (m) => warnings.push(m)), 4)
  assert.equal(resolveMaxInflight('1', (m) => warnings.push(m)), 1)
  assert.equal(warnings.length, 0)
})

test('parseBusyError returns the 503 and sets Retry-After: 5', () => {
  const headers: Record<string, unknown> = {}
  const event = {
    node: {
      res: {
        setHeader(name: string, value: unknown) {
          headers[name] = value
        }
      }
    },
    context: {}
  } as unknown as H3Event

  const err = parseBusyError(event)
  assert.ok(err instanceof H3Error)
  assert.equal(err.statusCode, 503)
  assert.equal(err.statusMessage, 'Service Unavailable')
  assert.equal(
    err.message,
    'The receipt service is busy — please try again in a few seconds'
  )
  assert.equal(String(headers['Retry-After']), '5')
})

test('the default instance acquires and releases', () => {
  assert.equal(isParseCapacityFull(), false)
  assert.equal(tryAcquireParseSlot(), true)
  releaseParseSlot()
  releaseParseSlot()
  assert.equal(isParseCapacityFull(), false)
})
