import type { Receipt, ReceiptItem } from '../types/receipt.ts'
import { MAX_AMOUNT, MAX_QUANTITY } from './number-input.ts'

export type TotalsCheck =
  | { kind: 'none' }
  | { kind: 'equal' }
  | { kind: 'tax-included' }
  | { kind: 'higher'; difference: number }
  | { kind: 'lower'; difference: number }

/** Returns the sum of price × quantity of all items. */
export function receiptSubtotal(receipt: Receipt): number {
  return receipt.items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  )
}

/** Returns the subtotal plus the tax. */
export function computedTotal(receipt: Receipt): number {
  return receiptSubtotal(receipt) + receipt.tax
}

// NaN fails each comparison, so these ranges also reject it.
function isAmount(value: number): boolean {
  return value >= 0 && value <= MAX_AMOUNT
}

function isValidLine({ name, quantity, price }: ReceiptItem): boolean {
  return (
    name.trim() !== '' &&
    quantity > 0 &&
    quantity <= MAX_QUANTITY &&
    isAmount(price)
  )
}

/** Returns true when the bill can be split. */
export function isValidReceipt(receipt: Receipt | null): boolean {
  // With a subtotal of 0, the tax goes to nobody.
  return (
    receipt !== null &&
    receiptSubtotal(receipt) > 0 &&
    isAmount(receipt.tax) &&
    receipt.items.every(isValidLine)
  )
}

/** Removes the empty lines, and names the lines that have only a price. */
export function cleanReceipt(receipt: Receipt): {
  receipt: Receipt
  removed: number[]
} {
  const items: ReceiptItem[] = []
  const removed: number[] = []
  receipt.items.forEach((item, index) => {
    const name = item.name.trim()
    if (!name && item.price === 0) {
      removed.push(index)
      return
    }
    items.push({ ...item, name: name || `Item ${items.length + 1}` })
  })
  return { receipt: { ...receipt, items }, removed }
}

// The toFixed removes the floating-point noise, as in splitBill.
function toMinor(amount: number, digits: number): number {
  return Math.round(Number((amount * 10 ** digits).toFixed(4)))
}

/** Returns the total as the currency shows it. It is equal to the total of the split. */
export function roundedTotal(receipt: Receipt, digits: number): number {
  return toMinor(computedTotal(receipt), digits) / 10 ** digits
}

/** Compares the total on the paper with the total of the lines and the tax. */
export function compareTotals(
  receipt: Receipt,
  printedTotal: number | null,
  digits: number
): TotalsCheck {
  if (printedTotal === null || printedTotal === 0) return { kind: 'none' }

  const printed = toMinor(printedTotal, digits)
  const computed = toMinor(computedTotal(receipt), digits)
  if (printed === computed) return { kind: 'equal' }
  if (
    receipt.tax > 0 &&
    printed === toMinor(receiptSubtotal(receipt), digits)
  ) {
    return { kind: 'tax-included' }
  }

  return {
    kind: printed > computed ? 'higher' : 'lower',
    difference: Math.abs(printed - computed) / 10 ** digits
  }
}
