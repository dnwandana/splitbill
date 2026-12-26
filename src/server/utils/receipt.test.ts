import test from 'node:test'
import assert from 'node:assert/strict'
import { parseReceiptResponse } from './receipt.ts'

const valid = {
  choices: [
    {
      message: {
        content: JSON.stringify({
          items: [{ name: 'Pizza', quantity: 1, price: 18 }],
          tax: 2,
          total: 20
        })
      }
    }
  ]
}

test('parses a valid completion into a receipt', () => {
  const receipt = parseReceiptResponse(valid)
  assert.equal(receipt.items.length, 1)
  assert.equal(receipt.items[0]!.name, 'Pizza')
  assert.equal(receipt.total, 20)
})

test('throws when choices are missing (upstream error envelope)', () => {
  assert.throws(() => parseReceiptResponse({ error: { message: 'no credits' } }))
})

test('throws when content is not valid JSON', () => {
  assert.throws(() =>
    parseReceiptResponse({ choices: [{ message: { content: 'not json' } }] })
  )
})

test('throws when JSON fails the receipt schema', () => {
  const bad = {
    choices: [{ message: { content: JSON.stringify({ items: 'nope' }) } }]
  }
  assert.throws(() => parseReceiptResponse(bad))
})

test('throws when the model returns a negative price', () => {
  const bad = {
    choices: [
      {
        message: {
          content: JSON.stringify({
            items: [{ name: 'Pizza', quantity: 1, price: -5 }],
            tax: 0,
            total: -5
          })
        }
      }
    ]
  }
  assert.throws(() => parseReceiptResponse(bad))
})

test('throws when the model returns a non-positive quantity', () => {
  const bad = {
    choices: [
      {
        message: {
          content: JSON.stringify({
            items: [{ name: 'Pizza', quantity: 0, price: 18 }],
            tax: 0,
            total: 18
          })
        }
      }
    ]
  }
  assert.throws(() => parseReceiptResponse(bad))
})

const completionWith = (body: unknown) => ({
  choices: [{ message: { content: JSON.stringify(body) } }]
})

const capItem = (over: Record<string, unknown> = {}) => ({
  name: 'Pizza',
  quantity: 1,
  price: 18,
  ...over
})

test('rejects a receipt with 201 items', () => {
  const items = Array.from({ length: 201 }, () => capItem())
  assert.throws(() =>
    parseReceiptResponse(completionWith({ items, tax: 0, total: 18 * 201 }))
  )
})

test('rejects an item name of 201 characters', () => {
  const items = [capItem({ name: 'a'.repeat(201) })]
  assert.throws(() =>
    parseReceiptResponse(completionWith({ items, tax: 0, total: 18 }))
  )
})

test('rejects quantity 10001', () => {
  const items = [capItem({ quantity: 10001 })]
  assert.throws(() =>
    parseReceiptResponse(completionWith({ items, tax: 0, total: 18 }))
  )
})

test('rejects price 1e10', () => {
  const items = [capItem({ price: 1e10 })]
  assert.throws(() =>
    parseReceiptResponse(completionWith({ items, tax: 0, total: 18 }))
  )
})

test('rejects tax 1e10', () => {
  assert.throws(() =>
    parseReceiptResponse(
      completionWith({ items: [capItem()], tax: 1e10, total: 18 })
    )
  )
})

test('rejects total 1e10', () => {
  assert.throws(() =>
    parseReceiptResponse(
      completionWith({ items: [capItem()], tax: 0, total: 1e10 })
    )
  )
})

test('accepts every value at its cap', () => {
  const items = Array.from({ length: 200 }, () =>
    capItem({ name: 'a'.repeat(200), quantity: 10000, price: 1e9 })
  )
  const receipt = parseReceiptResponse(
    completionWith({ items, tax: 1e9, total: 1e9 })
  )
  assert.equal(receipt.items.length, 200)
  assert.equal(receipt.items[0]!.name.length, 200)
  assert.equal(receipt.items[0]!.quantity, 10000)
  assert.equal(receipt.items[0]!.price, 1e9)
})

test('rejects a reply with no items', () => {
  assert.throws(
    () => parseReceiptResponse(completionWith({ items: [], tax: 0, total: 20 })),
    { message: 'Model output failed receipt schema validation' }
  )
})
