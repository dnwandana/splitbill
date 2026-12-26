import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createReceiptParse, type ReceiptParseDeps } from './receiptParse.ts'
import type { Receipt } from '../types/receipt.ts'

const receipt: Receipt = {
  items: [{ name: 'Chicken Satay', quantity: 1, price: 38 }],
  tax: 3.8,
  total: 41.8
}
const photo = (name: string) => new File(['x'], name, { type: 'image/png' })
const settle = () => wait(0)

function setup(overrides: Partial<ReceiptParseDeps> = {}) {
  const requests: { signal: AbortSignal; reply: PromiseWithResolvers<Receipt> }[] = []
  const done: { receipt: Receipt; seconds: number }[] = []
  const failed: string[] = []
  const clock = { ms: 1_000 }
  const parse = createReceiptParse({
    request: (_photo, signal) => {
      const reply = Promise.withResolvers<Receipt>()
      requests.push({ signal, reply })
      return reply.promise
    },
    shrink: async (file) => file,
    now: () => clock.ms,
    timeoutMs: 1_000,
    onDone: (value, seconds) => done.push({ receipt: value, seconds }),
    onFailed: (reason) => failed.push(reason),
    ...overrides
  })
  return { parse, requests, done, failed, clock }
}

test('a reply gives done, with the seconds since the start', async () => {
  const { parse, requests, done, clock } = setup()
  const run = parse.start(photo('a.png'))
  assert.deepEqual(parse.state.value, { status: 'reading', startedAt: 1_000 })
  await settle()
  clock.ms = 8_000
  requests[0]!.reply.resolve(receipt)
  await run
  assert.deepEqual(parse.state.value, { status: 'done' })
  assert.deepEqual(done, [{ receipt, seconds: 7 }])
})

test('a late reply after a new start changes nothing', async () => {
  const { parse, requests, done } = setup()
  const first = parse.start(photo('a.png'))
  await settle()
  const second = parse.start(photo('b.png'))
  await settle()
  assert.equal(requests[0]!.signal.aborted, true)
  requests[0]!.reply.resolve(receipt)
  await first
  assert.equal(parse.state.value.status, 'reading')
  assert.equal(done.length, 0)
  requests[1]!.reply.resolve(receipt)
  await second
  assert.equal(done.length, 1)
})

test('cancel aborts the request, gives idle, and reports no failure', async () => {
  const { parse, requests, failed } = setup()
  const run = parse.start(photo('a.png'))
  await settle()
  parse.cancel()
  assert.equal(requests[0]!.signal.aborted, true)
  requests[0]!.reply.reject(new DOMException('stopped', 'AbortError'))
  await run
  assert.deepEqual(parse.state.value, { status: 'idle' })
  assert.deepEqual(failed, [])
})

test('the run starts before shrink, so cancel during shrink sends no request', async () => {
  const small = Promise.withResolvers<Blob>()
  const { parse, requests } = setup({ shrink: () => small.promise })
  const run = parse.start(photo('a.png'))
  assert.equal(parse.state.value.status, 'reading')
  parse.cancel()
  small.resolve(new Blob(['x']))
  await run
  assert.equal(requests.length, 0)
  assert.deepEqual(parse.state.value, { status: 'idle' })
})

test('no reply before timeoutMs gives timeout, one time', async () => {
  const { parse, requests, done, failed } = setup({ timeoutMs: 10 })
  const run = parse.start(photo('a.png'))
  await wait(40)
  assert.deepEqual(parse.state.value, { status: 'failed', reason: 'timeout' })
  assert.equal(requests[0]!.signal.aborted, true)
  requests[0]!.reply.resolve(receipt)
  await run
  assert.deepEqual(failed, ['timeout'])
  assert.equal(done.length, 0)
})

test('a reply with no items gives not-readable', async () => {
  const { parse, failed, done } = setup({
    request: async () => ({ items: [], tax: 0, total: 0 })
  })
  await parse.start(photo('a.png'))
  assert.deepEqual(parse.state.value, { status: 'failed', reason: 'not-readable' })
  assert.deepEqual(failed, ['not-readable'])
  assert.equal(done.length, 0)
})

test('a shrink failure gives not-readable and sends no request', async () => {
  const { parse, requests, failed } = setup({
    shrink: () => Promise.reject(new Error('cannot decode'))
  })
  await parse.start(photo('a.png'))
  assert.equal(requests.length, 0)
  assert.deepEqual(failed, ['not-readable'])
})

test('the status of the request error gives the reason', async () => {
  const cases = [[429, 'limit'], [503, 'busy'], [undefined, 'network']] as const
  for (const [status, reason] of cases) {
    const { parse, failed } = setup({
      request: () => Promise.reject(Object.assign(new Error('failed'), { status }))
    })
    await parse.start(photo('a.png'))
    assert.deepEqual(failed, [reason])
  }
})

test('retry sends the same photo again after a failure only', async () => {
  let calls = 0
  const { parse, done } = setup({
    request: async () => {
      calls += 1
      if (calls === 1) throw Object.assign(new Error('failed'), { status: 502 })
      return receipt
    }
  })
  await parse.retry()
  assert.equal(calls, 0)
  await parse.start(photo('a.png'))
  await parse.retry()
  assert.equal(done.length, 1)
  await parse.retry()
  assert.equal(calls, 2)
})

test('start with the same file while reading or done does nothing', async () => {
  const { parse, requests } = setup()
  const file = photo('a.png')
  const run = parse.start(file)
  await settle()
  await parse.start(file)
  assert.equal(requests.length, 1)
  requests[0]!.reply.resolve(receipt)
  await run
  await parse.start(file)
  assert.equal(requests.length, 1)
  assert.equal(parse.state.value.status, 'done')
})
