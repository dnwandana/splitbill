// parseFloat turns '1e400' into Infinity, which an isNaN check does not catch.

// The same caps as the server receipt schema. Two finite values can still
// give an Infinity product, so the edits need a maximum too.
export const MAX_QUANTITY = 10_000
export const MAX_AMOUNT = 1e9

/**
 * Returns the parsed number if it is finite, above 0, and not above `max`,
 * else null.
 */
export function toPositiveFinite(
  value: unknown,
  max: number = Infinity
): number | null {
  const n = parseFloat(String(value))
  return Number.isFinite(n) && n > 0 && n <= max ? n : null
}

/**
 * Returns the parsed number if it is finite, 0 or above, and not above
 * `max`, else null.
 */
export function toNonNegativeFinite(
  value: unknown,
  max: number = Infinity
): number | null {
  const n = parseFloat(String(value))
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null
}
