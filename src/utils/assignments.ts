export type ItemAssignments = Record<number, Record<number, number>>

// Reindex assignments after the participant at `removedIndex` is removed:
// drop their entries and shift every higher participant index down by one.
export function reindexAfterParticipantRemoval(
  assignments: ItemAssignments,
  removedIndex: number
): ItemAssignments {
  const result: ItemAssignments = {}
  for (const itemIndexStr of Object.keys(assignments)) {
    const itemIndex = Number(itemIndexStr)
    const itemMap = assignments[itemIndex]
    if (!itemMap) continue
    const newItemMap: Record<number, number> = {}
    for (const pIndexStr of Object.keys(itemMap)) {
      const pIndex = Number(pIndexStr)
      if (pIndex === removedIndex) continue
      const newPIndex = pIndex > removedIndex ? pIndex - 1 : pIndex
      const quantity = itemMap[pIndex]
      if (quantity !== undefined) newItemMap[newPIndex] = quantity
    }
    result[itemIndex] = newItemMap
  }
  return result
}

// Reindex assignments after the item at `removedItemIndex` is removed:
// keep lower item keys, drop the removed one, shift higher item keys down by one.
export function reindexAfterItemRemoval(
  assignments: ItemAssignments,
  removedItemIndex: number
): ItemAssignments {
  const result: ItemAssignments = {}
  for (const itemIndexStr of Object.keys(assignments)) {
    const itemIndex = Number(itemIndexStr)
    const itemMap = assignments[itemIndex]
    if (!itemMap) continue
    if (itemIndex < removedItemIndex) {
      result[itemIndex] = itemMap
    } else if (itemIndex > removedItemIndex) {
      result[itemIndex - 1] = itemMap
    }
  }
  return result
}

export const MAX_WEIGHT = 99

// Adds the person with weight 1, or removes the person at any weight.
export function togglePerson(
  assignments: ItemAssignments,
  item: number,
  person: number
): ItemAssignments {
  const row = { ...assignments[item] }
  if (row[person] === undefined) row[person] = 1
  else Reflect.deleteProperty(row, person)
  return { ...assignments, [item]: row }
}

export function assignEveryone(
  assignments: ItemAssignments,
  item: number,
  peopleCount: number
): ItemAssignments {
  const row: Record<number, number> = {}
  for (let person = 0; person < peopleCount; person++) row[person] = 1
  return { ...assignments, [item]: row }
}

export function clearItem(
  assignments: ItemAssignments,
  item: number
): ItemAssignments {
  return { ...assignments, [item]: {} }
}

// A minus at weight 1 removes the person, so a weight is never 0.
export function changeWeight(
  assignments: ItemAssignments,
  item: number,
  person: number,
  delta: 1 | -1
): ItemAssignments {
  const weight = assignments[item]?.[person]
  if (weight === undefined) return assignments
  const next = weight + delta
  if (next < 1) return togglePerson(assignments, item, person)
  if (next > MAX_WEIGHT) return assignments
  return { ...assignments, [item]: { ...assignments[item], [person]: next } }
}

export function splitEqually(
  assignments: ItemAssignments,
  item: number
): ItemAssignments {
  const people = Object.keys(assignments[item] ?? {})
  const row: Record<number, number> = {}
  for (const person of people) row[Number(person)] = 1
  return { ...assignments, [item]: row }
}

export function isUnequal(assignments: ItemAssignments, item: number): boolean {
  return new Set(Object.values(assignments[item] ?? {})).size > 1
}

export function unassignedItems(
  assignments: ItemAssignments,
  itemCount: number
): number[] {
  const result: number[] = []
  for (let item = 0; item < itemCount; item++) {
    if (Object.keys(assignments[item] ?? {}).length === 0) result.push(item)
  }
  return result
}
