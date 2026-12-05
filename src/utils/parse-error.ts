// nginx and a crashed upstream send errors with no JSON body, so the status selects the message.
const STATUS_MESSAGES: Record<number, string> = {
  413: 'This image is too large. The limit is 10 MB.',
  429: 'Too many uploads. Please wait a minute and try again.',
  502: 'The receipt service is not available. Please try again.',
  503: 'The receipt service is busy. Please try again in a few seconds.',
  504: 'The receipt service is not available. Please try again.'
}

const FALLBACK_MESSAGE = 'Failed to parse receipt'

/** Returns the message to show for a failed receipt parse. */
export function parseErrorMessage(
  status: number | undefined,
  serverMessage: string | undefined
): string {
  if (typeof serverMessage === 'string' && serverMessage.length > 0) {
    return serverMessage
  }
  if (status !== undefined && Object.hasOwn(STATUS_MESSAGES, status)) {
    return STATUS_MESSAGES[status] as string
  }
  return FALLBACK_MESSAGE
}
