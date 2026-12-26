import type { Locator, Page } from '@playwright/test'

export const box = async (target: Locator) => (await target.boundingBox())!

/** Gives the edges of the frame content: 1,180 px at most, with 18 px gutters. */
export async function frameEdges(page: Page) {
  const main = await box(page.locator('main#main-content'))
  const width = Math.min(main.width, 1180)
  const left = main.x + (main.width - width) / 2 + 18
  return { left, right: left + width - 36, center: main.x + main.width / 2 }
}
