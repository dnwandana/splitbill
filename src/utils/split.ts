import type { Receipt } from '../types/receipt'
import type { ItemAssignments } from './assignments.ts'

export interface ShareLine {
  itemIndex: number
  name: string
  weight: number
  totalWeight: number
  amount: number
}

export interface PersonShare {
  index: number
  lines: ShareLine[]
  tax: number
  total: number
}

export interface BillSplit {
  people: PersonShare[]
  total: number
}

/**
 * Splits `total` whole units in proportion to `parts` (largest-remainder
 * method). A sum of 0 gives only zeros. A tie goes to the lower index.
 */
export function allocateMinor(total: number, parts: number[]): number[] {
  const sum = parts.reduce((s, part) => s + part, 0)
  if (sum <= 0) return parts.map(() => 0)
  const exact = parts.map((part) => (part / sum) * total)
  const result = exact.map(Math.floor)
  const left = total - result.reduce((s, units) => s + units, 0)
  const order = exact
    .map((value, index) => ({ index, remainder: value - result[index]! }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
  for (const { index } of order.slice(0, left)) result[index]! += 1
  return result
}

/**
 * Splits a receipt so that the lines and the tax of each person add up to the
 * total of that person. The sums use whole minor units (`digits` decimals).
 */
export function splitBill(
  receipt: Receipt,
  peopleCount: number,
  assignments: ItemAssignments,
  digits: number
): BillSplit {
  const factor = 10 ** digits
  const costs = receipt.items.map((i) => i.price * i.quantity * factor)
  const subtotal = costs.reduce((s, cost) => s + cost, 0)

  // 1. The raw share of each person, in minor units with a fraction.
  const raw = Array.from({ length: peopleCount }, (_, person) => {
    const lines: Omit<ShareLine, 'amount'>[] = []
    const parts: number[] = []
    receipt.items.forEach(({ name }, itemIndex) => {
      const row = assignments[itemIndex] ?? {}
      const weight = row[person] ?? 0
      if (weight <= 0) return
      const totalWeight = Object.values(row).reduce((s, w) => s + w, 0)
      lines.push({ itemIndex, name, weight, totalWeight })
      parts.push((costs[itemIndex]! * weight) / totalWeight)
    })
    const itemsPart = parts.reduce((s, part) => s + part, 0)
    const taxPart =
      subtotal > 0 ? (itemsPart / subtotal) * receipt.tax * factor : 0
    return { lines, parts, taxPart, total: itemsPart + taxPart }
  })

  // 2. The rounded sum goes to the people.
  const rawTotal = raw.reduce((s, person) => s + person.total, 0)
  // toFixed removes floating-point noise before the round at a half unit
  const total = Math.round(Number(rawTotal.toFixed(4)))
  const totals = allocateMinor(total, raw.map((person) => person.total))

  // 3. The total of each person goes to the lines, and then to the tax.
  const people = raw.map(({ lines, parts, taxPart }, index) => {
    const allParts = receipt.tax > 0 ? [...parts, taxPart] : parts
    const units = allocateMinor(totals[index]!, allParts)
    return {
      index,
      lines: lines.map((line, i) => ({ ...line, amount: units[i]! / factor })),
      tax: (units[lines.length] ?? 0) / factor,
      total: totals[index]! / factor
    }
  })
  return { people, total: total / factor }
}
