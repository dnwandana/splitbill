import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import type { H3Error, H3Event } from 'h3'
import { parseMultipartBuffer, readCappedBody } from './read-capped-body.ts'

// a fake h3 event: no `_requestBody`, no `web`, a stream as `node.req`
function fakeEvent(headers: Record<string, string> = {}) {
  const req = Object.assign(new PassThrough(), { headers, method: 'POST' })
  const resHeaders: Record<string, string> = {}
  const res = {
    setHeader(name: string, value: string | number) {
      resHeaders[name.toLowerCase()] = String(value)
    }
  }
  const event = {
    method: 'POST',
    context: {},
    node: { req, res }
  } as unknown as H3Event
  return { event, req, resHeaders }
}

test('returns the same bytes when the body is under the cap', async () => {
  const { event, req } = fakeEvent()
  const body = readCappedBody(event, 10)
  req.write(Buffer.from('hello'))
  req.end(Buffer.from('!!'))
  assert.deepEqual(await body, Buffer.from('hello!!'))
})

test('accepts a body of exactly the cap', async () => {
  const { event, req } = fakeEvent()
  const body = readCappedBody(event, 10)
  req.end(Buffer.alloc(10, 1))
  assert.equal((await body).length, 10)
})

const is413 = (err: H3Error) => {
  assert.equal(err.statusCode, 413)
  assert.equal(err.statusMessage, 'Payload Too Large')
  assert.equal(err.message, 'File size cannot exceed 10MB')
  return true
}

test('rejects with 413 over the cap, stops buffering, and sets Connection: close', async () => {
  const { event, req, resHeaders } = fakeEvent()
  const body = readCappedBody(event, 10)
  req.write(Buffer.alloc(6))
  req.write(Buffer.alloc(6))
  // no listener holds further chunks; the stream drains; the socket stays open
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(req.listenerCount('data'), 0)
  assert.equal(req.readableFlowing, true)
  assert.equal(req.destroyed, false)
  assert.equal(resHeaders.connection, 'close')
  req.end(Buffer.alloc(1024))
  await assert.rejects(body, is413)
})

// An unread body at the close makes TCP send a reset, and the client can
// lose the 413.
test('the 413 waits until the rest of the body is drained', async () => {
  const { event, req } = fakeEvent()
  let settled = false
  const body = readCappedBody(event, 10)
  body.catch(() => {}).finally(() => (settled = true))
  req.write(Buffer.alloc(12))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(settled, false)
  req.end(Buffer.alloc(1024))
  await assert.rejects(body, is413)
})

test('the 413 comes after the drain timeout when the body does not end', async () => {
  const { event, req } = fakeEvent()
  const body = readCappedBody(event, 10, 20)
  req.write(Buffer.alloc(12))
  await assert.rejects(body, is413)
  req.destroy()
})

test('rejects when the request emits aborted', async () => {
  const { event, req } = fakeEvent()
  const body = readCappedBody(event, 1024)
  req.write(Buffer.from('partial'))
  req.emit('aborted')
  await assert.rejects(body, (err: H3Error) => {
    assert.equal(err.statusCode, 400)
    assert.equal(err.message, 'Request body is incomplete')
    return true
  })
  req.destroy()
})

// The socket can close before the handler adds its listeners.
test('rejects at once when the request is already destroyed', async () => {
  const { event, req } = fakeEvent()
  req.destroy()
  await new Promise((resolve) => setImmediate(resolve))
  await assert.rejects(readCappedBody(event, 1024), (err: H3Error) => {
    assert.equal(err.statusCode, 400)
    assert.equal(err.message, 'Request body is incomplete')
    return true
  })
})

test('rejects when the stream is destroyed mid-body', async () => {
  const { event, req } = fakeEvent()
  const body = readCappedBody(event, 1024)
  req.write(Buffer.from('partial'))
  req.destroy()
  await assert.rejects(body, (err: H3Error) => {
    assert.equal(err.statusCode, 400)
    assert.equal(err.message, 'Request body is incomplete')
    return true
  })
})

test('rejects when the stream errors mid-body', async () => {
  const { event, req } = fakeEvent()
  const body = readCappedBody(event, 1024)
  req.write(Buffer.from('partial'))
  req.destroy(new Error('aborted'))
  await assert.rejects(body, (err: H3Error) => {
    assert.equal(err.statusCode, 400)
    return true
  })
})

test('parseMultipartBuffer parses a two-part form from the buffer and clears the symbol', async () => {
  const boundary = 'splitbill-test'
  const { event, req } = fakeEvent({
    'content-type': `multipart/form-data; boundary=${boundary}`
  })
  const shape = event as unknown as Record<string, unknown>
  assert.equal(shape._requestBody, undefined)
  assert.equal(shape.web, undefined)

  const raw = Buffer.from(
    `--${boundary}\r\n` +
      'Content-Disposition: form-data; name="note"\r\n\r\n' +
      'hello\r\n' +
      `--${boundary}\r\n` +
      'Content-Disposition: form-data; name="receipt"; filename="r.png"\r\n' +
      'Content-Type: image/png\r\n\r\n' +
      'PNGDATA\r\n' +
      `--${boundary}--\r\n`
  )
  const parts = await parseMultipartBuffer(event, raw)

  assert.ok(parts)
  assert.equal(parts.length, 2)
  assert.equal(parts[0]!.name, 'note')
  assert.equal(parts[0]!.data.toString(), 'hello')
  assert.equal(parts[1]!.name, 'receipt')
  assert.equal(parts[1]!.filename, 'r.png')
  assert.equal(parts[1]!.type, 'image/png')
  assert.equal(parts[1]!.data.toString(), 'PNGDATA')
  // the request must not keep the buffer alive during the fetch
  assert.equal(
    Object.getOwnPropertySymbols(req).includes(Symbol.for('h3RawBody')),
    false
  )
})
