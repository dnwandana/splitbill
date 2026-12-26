import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_AMOUNT,
  MAX_QUANTITY,
  parseAmount,
  parseQuantity
} from './number-input.ts'

// Two finite values can still give an Infinity product.
test('the caps are the same as in the server receipt schema', () => {
  assert.equal(MAX_QUANTITY, 10_000)
  assert.equal(MAX_AMOUNT, 1e9)
})

test('parseAmount reads a point or a comma as the decimal sign', () => {
  assert.equal(parseAmount('12.50', 2), 12.5)
  assert.equal(parseAmount('12,50', 2), 12.5)
  assert.equal(parseAmount(' 7 ', 2), 7)
  assert.equal(parseAmount(',5', 2), 0.5)
  assert.equal(parseAmount('0', 2), 0)
  assert.equal(parseAmount('25000', 0), 25000)
  assert.equal(parseAmount('1,234', 3), 1.234)
})

test('parseAmount rejects thousands signs and too many decimals', () => {
  for (const text of [
    '1,234',
    '1.234',
    '1,234.50',
    '1.234,50',
    '1 234',
    '12.505'
  ]) {
    assert.equal(parseAmount(text, 2), null, text)
  }
  assert.equal(parseAmount('25.000', 0), null)
  assert.equal(parseAmount('12.5', 0), null)
})

test('parseAmount rejects text that is not a plain number', () => {
  for (const text of [
    '',
    ' ',
    '.',
    '12.',
    '-1',
    '+1',
    '1e3',
    '$5',
    'abc',
    '5 USD'
  ]) {
    assert.equal(parseAmount(text, 2), null, `input: "${text}"`)
  }
})

test('parseAmount stops at MAX_AMOUNT', () => {
  assert.equal(parseAmount('1000000000', 2), MAX_AMOUNT)
  assert.equal(parseAmount('1000000000.01', 2), null)
})

test('parseQuantity accepts 3 decimals or fewer, above 0', () => {
  assert.equal(parseQuantity('2'), 2)
  assert.equal(parseQuantity('0,5'), 0.5)
  assert.equal(parseQuantity('1.255'), 1.255)
  assert.equal(parseQuantity('10000'), MAX_QUANTITY)
  for (const text of ['', '0', '0.000', '-1', '1.2555', '10001', '1e2']) {
    assert.equal(parseQuantity(text), null, `input: "${text}"`)
  }
})
