import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseErrorMessage } from './parse-error.ts'

test('parseErrorMessage uses the server message when it is present', () => {
  assert.equal(
    parseErrorMessage(413, 'File size cannot exceed 10MB'),
    'File size cannot exceed 10MB'
  )
  assert.equal(
    parseErrorMessage(429, 'Too many requests — please wait a moment and try again'),
    'Too many requests — please wait a moment and try again'
  )
  assert.equal(parseErrorMessage(500, 'Upstream said no'), 'Upstream said no')
})

test('parseErrorMessage ignores an empty server message', () => {
  assert.equal(
    parseErrorMessage(429, ''),
    'Too many uploads. Please wait a minute and try again.'
  )
})

// nginx sends 413 and 429 as HTML, so the client gets no data.message.
test('parseErrorMessage maps 413 with no server message', () => {
  assert.equal(
    parseErrorMessage(413, undefined),
    'This image is too large. The limit is 10 MB.'
  )
})

test('parseErrorMessage maps 429 with no server message', () => {
  assert.equal(
    parseErrorMessage(429, undefined),
    'Too many uploads. Please wait a minute and try again.'
  )
})

test('parseErrorMessage maps 503 with no server message', () => {
  assert.equal(
    parseErrorMessage(503, undefined),
    'The receipt service is busy. Please try again in a few seconds.'
  )
})

test('parseErrorMessage maps 502 and 504 with no server message', () => {
  assert.equal(
    parseErrorMessage(502, undefined),
    'The receipt service is not available. Please try again.'
  )
  assert.equal(
    parseErrorMessage(504, undefined),
    'The receipt service is not available. Please try again.'
  )
})

test('parseErrorMessage falls back for any other status', () => {
  assert.equal(parseErrorMessage(500, undefined), 'Failed to parse receipt')
  assert.equal(parseErrorMessage(400, undefined), 'Failed to parse receipt')
})

test('parseErrorMessage falls back when there is no status', () => {
  assert.equal(parseErrorMessage(undefined, undefined), 'Failed to parse receipt')
})
