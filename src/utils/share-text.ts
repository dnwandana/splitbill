import type { BillSplit, PersonShare, ShareLine } from './split.ts'

export interface ShareLabels {
  names: string[]
  format: (amount: number) => string
}

/** Returns the fraction of a line, or `null` when one person has the full item. */
export function lineFraction(line: ShareLine): string | null {
  // The fraction is not reduced, because it shows the weights that the person selected.
  return line.weight === line.totalWeight ? null : `${line.weight}/${line.totalWeight}`
}

/** Builds the text that lists the total of each person. */
export function billShareText(split: BillSplit, labels: ShareLabels, hasTax: boolean): string {
  return [
    `Bill split, ${labels.format(split.total)}${hasTax ? ' with tax and service' : ''}`,
    '',
    ...split.people.map(share => `${labels.names[share.index]}: ${labels.format(share.total)}`),
    '',
    'Split with splitbill.wandana.dev'
  ].join('\n')
}

/** Builds the text that lists the items of one person. */
export function personShareText(share: PersonShare, labels: ShareLabels): string {
  const lines = share.lines.map((line) => {
    const fraction = lineFraction(line)
    const name = fraction ? `${line.name} (${fraction})` : line.name
    return `${name}: ${labels.format(line.amount)}`
  })
  if (share.tax !== 0) lines.push(`Tax and service: ${labels.format(share.tax)}`)

  const title = `${labels.names[share.index]}, your share is ${labels.format(share.total)}`
  // A person with no line and no tax must not get a line break at the end.
  return lines.length ? `${title}\n\n${lines.join('\n')}` : title
}
