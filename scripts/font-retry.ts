const TRIES = 8
const DELAY_MS = 250

/**
 * Returns a `fetch` that tries again when a connection to `host` fails.
 * Requests to a different host get one attempt.
 */
export function retryFetch(fetchFn: typeof fetch, host: string, delayMs = DELAY_MS): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    for (let tries = url.host === host ? TRIES : 1; ; tries--) {
      try {
        return await fetchFn(input, init)
      } catch (error) {
        if (tries <= 1) throw error
        await new Promise((resolve) => setTimeout(resolve, delayMs))
      }
    }
  }
}
