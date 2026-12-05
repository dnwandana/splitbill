import { createError, readMultipartFormData, setResponseHeader } from 'h3'
import type { H3Event, MultiPartData } from 'h3'

/** h3 `readRawBody` returns this value as it is when it is a `Buffer`. */
const RAW_BODY_SYMBOL = Symbol.for('h3RawBody')

/** The longest time that the 413 waits for the rest of the body. */
const DRAIN_TIMEOUT_MS = 2_000

/**
 * Reads the request body into one buffer, with a cap of `maxBytes`.
 * Rejects with a 413 when the body is larger than the cap. Rejects with a
 * 400 when the stream errors, aborts, or closes before `end`.
 */
export function readCappedBody(
  event: H3Event,
  maxBytes: number,
  drainTimeoutMs: number = DRAIN_TIMEOUT_MS
): Promise<Buffer> {
  const req = event.node.req
  return new Promise<Buffer>((resolve, reject) => {
    // The socket can close before the handler runs. No event comes then.
    if (req.destroyed || req.readableAborted) {
      reject(
        createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: 'Request body is incomplete'
        })
      )
      return
    }

    let chunks: Buffer[] = []
    let received = 0

    const cleanup = () => {
      req.off('data', onData)
      req.off('end', onEnd)
      req.off('error', onError)
      req.off('aborted', onAborted)
      req.off('close', onClose)
    }

    const fail = (cause?: unknown) => {
      cleanup()
      chunks = []
      reject(
        createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: 'Request body is incomplete',
          cause
        })
      )
    }

    function onData(chunk: Buffer) {
      received += chunk.length
      if (received <= maxBytes) {
        chunks.push(chunk)
        return
      }
      cleanup()
      chunks = []
      // Discard the rest of the body. Keep the socket open, so that the
      // client gets the 413. Node closes the connection after the response.
      req.resume()
      setResponseHeader(event, 'Connection', 'close')
      // Send the 413 after the body is drained. Unread bytes at the close
      // make TCP send a reset, and the client can then lose the 413.
      const timer = setTimeout(rejectTooLarge, drainTimeoutMs)
      timer.unref()
      req.once('end', rejectTooLarge)
      req.once('close', rejectTooLarge)
      req.once('error', rejectTooLarge)

      function rejectTooLarge() {
        clearTimeout(timer)
        req.off('end', rejectTooLarge)
        req.off('close', rejectTooLarge)
        req.off('error', rejectTooLarge)
        reject(
          createError({
            statusCode: 413,
            statusMessage: 'Payload Too Large',
            message: 'File size cannot exceed 10MB'
          })
        )
      }
    }

    function onEnd() {
      cleanup()
      const body = Buffer.concat(chunks)
      chunks = []
      resolve(body)
    }

    function onError(error: Error) {
      fail(error)
    }

    function onAborted() {
      fail()
    }

    function onClose() {
      fail()
    }

    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onError)
    req.on('aborted', onAborted)
    req.on('close', onClose)
  })
}

/**
 * Parses a multipart body from a buffer that the caller read before.
 * h3 reads the buffer from the request symbol and not from the stream.
 * The symbol is deleted after the parse, so the request does not keep the
 * buffer alive.
 */
export async function parseMultipartBuffer(
  event: H3Event,
  raw: Buffer
): Promise<MultiPartData[] | undefined> {
  const req = event.node.req as unknown as Record<symbol, unknown>
  req[RAW_BODY_SYMBOL] = raw
  try {
    return await readMultipartFormData(event)
  } finally {
    Reflect.deleteProperty(req, RAW_BODY_SYMBOL)
  }
}
