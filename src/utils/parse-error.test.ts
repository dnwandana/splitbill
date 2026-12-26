import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PARSE_FAILURE_MESSAGES,
  parseFailureReason
} from './parse-error.ts'
import type { ParseFailureReason } from './parse-error.ts'

test('parseFailureReason maps each status to one reason', () => {
  const cases: [number | undefined, ParseFailureReason][] = [
    [413, 'too-large'],
    [422, 'not-readable'],
    [429, 'limit'],
    [502, 'service'],
    [503, 'busy'],
    [504, 'timeout'],
    [undefined, 'network'],
    [400, 'other'],
    [404, 'other'],
    [500, 'other']
  ]
  for (const [status, reason] of cases) {
    assert.equal(parseFailureReason(status), reason, `status ${status}`)
  }
})

test('PARSE_FAILURE_MESSAGES has the exact text for each reason', () => {
  assert.deepEqual(PARSE_FAILURE_MESSAGES, {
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
  })
})

test('the too-large message has no number', () => {
  assert.doesNotMatch(PARSE_FAILURE_MESSAGES['too-large'], /\d/)
})

test('the limit and busy messages tell the user to wait', () => {
  assert.match(PARSE_FAILURE_MESSAGES.limit, /Wait/)
  assert.match(PARSE_FAILURE_MESSAGES.busy, /Wait/)
})
