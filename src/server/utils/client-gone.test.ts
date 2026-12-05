import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import type { H3Event } from 'h3'
import { clientGoneSignal } from './client-gone.ts'

function fakeEvent(writableFinished: boolean, destroyed = false) {
  const res = Object.assign(new EventEmitter(), { writableFinished, destroyed })
  const event = { node: { req: new EventEmitter(), res } } as unknown as H3Event
  return { event, res }
}

test('aborts when the response closes before it finishes (client gone)', () => {
  const { event, res } = fakeEvent(false)
  const signal = clientGoneSignal(event)
  assert.equal(signal.aborted, false)
  res.emit('close')
  assert.equal(signal.aborted, true)
})

test('does not abort when the response closes after it finishes', () => {
  const { event, res } = fakeEvent(true)
  const signal = clientGoneSignal(event)
  res.emit('close')
  assert.equal(signal.aborted, false)
})

// The socket can close before the handler adds its listener.
test('aborts at once when the response is already destroyed', () => {
  const { event } = fakeEvent(false, true)
  assert.equal(clientGoneSignal(event).aborted, true)
})

test('does not abort when the response is destroyed after it finished', () => {
  const { event } = fakeEvent(true, true)
  assert.equal(clientGoneSignal(event).aborted, false)
})
