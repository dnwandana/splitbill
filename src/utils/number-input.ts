// The same caps as the server receipt schema. Two finite values can still
// give an Infinity product, so the edits need a maximum too.
export const MAX_QUANTITY = 10_000
export const MAX_AMOUNT = 1e9

// Accepts a point or a comma as the decimal sign, and no thousands sign.
function parseDecimal(text: string, digits: number): number | null {
  const match = /^(\d*)(?:[.,](\d+))?$/.exec(text.trim())
  if (!match) return null
  const [, whole = '', fraction = ''] = match
  if (!whole && !fraction) return null
  if (fraction.length > digits) return null
  return Number(`${whole}.${fraction}`)
}

/**
 * Returns the amount of a text field if it has `digits` decimals or fewer and
 * is from 0 to `MAX_AMOUNT`, else null.
 */
export function parseAmount(text: string, digits: number): number | null {
  const n = parseDecimal(text, digits)
  return n !== null && n <= MAX_AMOUNT ? n : null
}

/**
 * Returns the quantity of a text field if it has 3 decimals or fewer, is above
 * 0, and is not above `MAX_QUANTITY`, else null.
 */
export function parseQuantity(text: string): number | null {
  const n = parseDecimal(text, 3)
  return n !== null && n > 0 && n <= MAX_QUANTITY ? n : null
}
