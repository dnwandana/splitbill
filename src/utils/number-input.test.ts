import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_AMOUNT,
  MAX_QUANTITY,
  toPositiveFinite,
  toNonNegativeFinite
} from './number-input.ts'

test('toPositiveFinite accepts finite values above 0', () => {
  assert.equal(toPositiveFinite('2'), 2)
  assert.equal(toPositiveFinite(0.5), 0.5)
})

test('toPositiveFinite rejects 0, negatives, text, overflow, and empty input', () => {
  for (const value of ['0', '-1', 'abc', '1e400', Infinity, '']) {
    assert.equal(toPositiveFinite(value), null, `input: ${String(value)}`)
  }
})

test('toNonNegativeFinite accepts 0 and finite values above 0', () => {
  assert.equal(toNonNegativeFinite('0'), 0)
  assert.equal(toNonNegativeFinite('12.5'), 12.5)
})

test('toNonNegativeFinite rejects negatives, overflow, and NaN', () => {
  for (const value of ['-0.01', '1e400', NaN]) {
    assert.equal(toNonNegativeFinite(value), null, `input: ${String(value)}`)
  }
})

// Two finite values can still give an Infinity product.
test('the caps are the same as in the server receipt schema', () => {
  assert.equal(MAX_QUANTITY, 10_000)
  assert.equal(MAX_AMOUNT, 1e9)
})

test('toPositiveFinite accepts the max and rejects a value above it', () => {
  assert.equal(toPositiveFinite('10000', MAX_QUANTITY), 10_000)
  assert.equal(toPositiveFinite('10001', MAX_QUANTITY), null)
  assert.equal(toPositiveFinite('1e200', MAX_QUANTITY), null)
})

test('toNonNegativeFinite accepts the max and rejects a value above it', () => {
  assert.equal(toNonNegativeFinite('1e9', MAX_AMOUNT), 1e9)
  assert.equal(toNonNegativeFinite('1000000001', MAX_AMOUNT), null)
  assert.equal(toNonNegativeFinite('1e200', MAX_AMOUNT), null)
})
