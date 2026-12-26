import test from 'node:test'
import assert from 'node:assert/strict'
import { retryFetch } from './font-retry.ts'

const HOST = 'fonts.example'

/** Returns a fetch that fails `failures` times, and the count of its calls. */
function flaky(failures) {
  const state = { calls: 0 }
  const fetchFn = async () => {
    state.calls += 1
    if (state.calls <= failures) throw new TypeError('fetch failed')
    return new Response('font')
  }
  return { state, fetchFn }
}

test('retryFetch: tries again after a failed connection to the host', async () => {
  const { state, fetchFn } = flaky(3)
  const reply = await retryFetch(fetchFn, HOST, 0)(`https://${HOST}/a.woff2`)
  assert.equal(await reply.text(), 'font')
  assert.equal(state.calls, 4)
})

test('retryFetch: gives the error after 8 attempts', async () => {
  const { state, fetchFn } = flaky(100)
  await assert.rejects(retryFetch(fetchFn, HOST, 0)(new URL(`https://${HOST}/a.woff2`)), /fetch failed/)
  assert.equal(state.calls, 8)
})

test('retryFetch: gives a different host one attempt', async () => {
  const { state, fetchFn } = flaky(1)
  await assert.rejects(retryFetch(fetchFn, HOST, 0)('https://other.example/'), /fetch failed/)
  assert.equal(state.calls, 1)
})
