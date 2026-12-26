import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CURRENCY_OPTIONS,
  currencyDigits,
  detectUserCurrency,
  formatCurrencyAmount
} from './currency.ts'

test('currencyDigits gives the decimals that Intl shows', () => {
  for (const [currency, digits] of [
    ['USD', 2],
    ['EUR', 2],
    ['IDR', 0],
    ['JPY', 0],
    ['KRW', 0],
    ['VND', 0],
    ['KWD', 3]
  ] as const) {
    assert.equal(currencyDigits(currency), digits, currency)
  }
})

test('currencyDigits gives 2 for a code that Intl rejects', () => {
  assert.equal(currencyDigits('XX'), 2)
})

test('formatCurrencyAmount shows the decimals of currencyDigits', () => {
  assert.equal(formatCurrencyAmount(66667, 'en-US', 'JPY'), '¥66,667')
  assert.equal(formatCurrencyAmount(62.7, 'en-US', 'USD'), '$62.70')
})

test('CURRENCY_OPTIONS has 32 different codes, and USD is first', () => {
  assert.equal(CURRENCY_OPTIONS.length, 32)
  assert.equal(new Set(CURRENCY_OPTIONS.map((o) => o.value)).size, 32)
  assert.deepEqual(CURRENCY_OPTIONS[0], {
    label: 'US Dollar (USD)',
    value: 'USD'
  })
  for (const { label, value } of CURRENCY_OPTIONS) {
    assert.ok(label.endsWith(`(${value})`), label)
  }
})

test('detectUserCurrency gives the euro for Bulgaria', () => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { language: 'bg-BG', languages: ['bg-BG'] }
  })
  try {
    assert.equal(detectUserCurrency().currency, 'EUR')
  } finally {
    Object.defineProperty(globalThis, 'navigator', own)
  }
})
