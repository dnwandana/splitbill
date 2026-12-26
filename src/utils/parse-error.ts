export type ParseFailureReason =
  | 'too-large'
  | 'not-readable'
  | 'busy'
  | 'limit'
  | 'timeout'
  | 'service'
  | 'network'
  | 'other'

const STATUS_REASONS: Record<number, ParseFailureReason> = {
  413: 'too-large',
  422: 'not-readable',
  429: 'limit',
  502: 'service',
  503: 'busy',
  504: 'timeout'
}

/** Returns the reason for a failed parse. No status means that no reply came. */
export function parseFailureReason(status: number | undefined): ParseFailureReason {
  if (status === undefined) {
    return 'network'
  }
  return STATUS_REASONS[status] ?? 'other'
}

// The text depends only on the reason, so no text from the server gets to the page.
export const PARSE_FAILURE_MESSAGES: Record<ParseFailureReason, string> = {
  'too-large':
    'This photo is too large to send. Take another photo, or enter the items by hand.',
  'not-readable':
    'SplitBill cannot read the items on this photo.',
  busy:
    'The receipt service is busy. Wait a few seconds before you try again, or enter the items by hand.',
  limit:
    'You sent many photos in a short time. Wait a few minutes before you try again, or enter the items by hand.',
  timeout:
    'The receipt service did not answer in time. Try again, or enter the items by hand.',
  service:
    'The receipt service is not available. Try again, or enter the items by hand.',
  network:
    'SplitBill cannot connect to the server. Check your internet connection, and try again.',
  other:
    'An unknown error stopped the receipt service. Try again, or enter the items by hand.'
}
