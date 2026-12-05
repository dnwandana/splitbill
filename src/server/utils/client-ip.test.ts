import test from 'node:test'
import assert from 'node:assert/strict'
import type { H3Event } from 'h3'
import { clientIp } from './client-ip.ts'
import { MAX_FILE_BYTES, MAX_REQUEST_BYTES } from './parse-limits.ts'
import { consumeRateLimit } from './rate-limit.ts'

// Use null for "no socket address". An undefined argument gets the default value.
function fakeEvent(
  headers: Record<string, string>,
  remoteAddress: string | null = '10.0.0.5',
  context: Record<string, unknown> = {}
): H3Event {
  const socket = remoteAddress === null ? {} : { remoteAddress }
  return {
    node: { req: { headers, socket } },
    context
  } as unknown as H3Event
}

const xff = (value: string) => fakeEvent({ 'x-forwarded-for': value })

test('parse limits have the spec values', () => {
  assert.equal(MAX_FILE_BYTES, 10 * 1024 * 1024)
  assert.equal(MAX_REQUEST_BYTES, 10 * 1024 * 1024 + 64 * 1024)
})

test('A1: a rotated first entry with a fixed last entry gives the same key', () => {
  const a = clientIp(xff('1.1.1.1, 203.0.113.7'), true)
  const b = clientIp(xff('9.9.9.9, 203.0.113.7'), true)
  assert.equal(a, '203.0.113.7')
  assert.equal(b, '203.0.113.7')
})

test('A2: a fixed single entry gives the same key', () => {
  assert.equal(clientIp(xff('203.0.113.7'), true), '203.0.113.7')
  assert.equal(clientIp(xff('203.0.113.7'), true), '203.0.113.7')
})

test('A3: trustProxy=false ignores XFF and uses the socket address', () => {
  assert.equal(clientIp(xff('1.1.1.1, 203.0.113.7'), false), '10.0.0.5')
})

test('A4: a forged victim IP in the first position does not touch the victim bucket', () => {
  const config = { perMin: 5, perHour: 20 }
  const store = new Map<string, number[]>()
  const now = 1_000_000
  for (let i = 0; i < 6; i++) {
    const key = clientIp(xff('198.51.100.9, 203.0.113.66'), true)
    consumeRateLimit(store, key, now + i, config)
  }
  assert.equal(store.has('198.51.100.9'), false)
  assert.equal(consumeRateLimit(store, '198.51.100.9', now + 10, config).allowed, true)
})

test('an empty header falls back to the socket address', () => {
  assert.equal(clientIp(xff(''), true), '10.0.0.5')
})

test('a header of only commas and spaces falls back to the socket address', () => {
  assert.equal(clientIp(xff(' , ,, '), true), '10.0.0.5')
})

test('spaces around entries are trimmed', () => {
  assert.equal(clientIp(xff('  1.1.1.1 ,   203.0.113.7  '), true), '203.0.113.7')
})

test('a trailing comma is ignored', () => {
  assert.equal(clientIp(xff('1.1.1.1, 203.0.113.7,'), true), '203.0.113.7')
  assert.equal(clientIp(xff('1.1.1.1, 203.0.113.7, '), true), '203.0.113.7')
})

test('an IPv6 last entry is returned whole', () => {
  assert.equal(clientIp(xff('1.1.1.1, 2001:db8::1'), true), '2001:db8::1')
})

test('no header and no socket address gives unknown', () => {
  assert.equal(clientIp(fakeEvent({}, null), true), 'unknown')
  assert.equal(clientIp(fakeEvent({}, null), false), 'unknown')
  assert.equal(clientIp(fakeEvent({}, ''), true), 'unknown')
})

test('event.context.clientAddress is ignored', () => {
  const event = fakeEvent({}, '10.0.0.5', { clientAddress: '6.6.6.6' })
  assert.equal(clientIp(event, true), '10.0.0.5')
  assert.equal(clientIp(event, false), '10.0.0.5')
})
