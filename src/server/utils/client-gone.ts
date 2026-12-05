import type { H3Event } from 'h3'

/**
 * Returns a signal that aborts when the client closes the connection
 * before the response finishes.
 */
export function clientGoneSignal(event: H3Event): AbortSignal {
  const controller = new AbortController()
  const res = event.node.res
  const onClose = () => {
    if (!res.writableFinished) controller.abort()
  }
  // The socket can close before the handler runs. No `close` event comes
  // then.
  if (res.destroyed) onClose()
  else res.once('close', onClose)
  return controller.signal
}
