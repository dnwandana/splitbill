import { readFileSync } from 'node:fs'
import { test, expect } from './fixtures'
import { choosePhoto, addPeople, assignAll, SAMPLE_SHARES } from './walk'

test('guides describe both paths', () => {
  for (const path of ['CLAUDE.md', 'README.md']) {
    const guide = readFileSync(path, 'utf8')
    for (const phrase of ['Step 1 of 4', 'Step 1 of 5', '1,024 px']) expect(guide).toContain(phrase)
  }
})

test('six layouts', async ({ app, page }, info) => {
  await app.open()
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const size = page.viewportSize()!
  async function capture(name: string) {
    await page.evaluate(() => document.fonts.ready.then(() => true))
    for (const width of [740, 768, 1023, 1024, size.width]) {
      await page.setViewportSize({ width, height: width === 740 ? 360 : size.height })
      await page.evaluate(
        () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
      )
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' ' + width
      ).toBe(true)
    }
    const path = info.outputPath(name + '.png')
    await page.screenshot({ path, fullPage: true, animations: 'disabled' })
    await info.attach(name, { path, contentType: 'image/png' })
  }
  await capture('landing')
  await choosePhoto(page)
  await capture('photo')
  await click('Use this photo')
  await addPeople(page, ['Ana', 'Ben', 'Chloe'])
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await capture('people')
  await click('Check the items')
  await expect(page).toHaveURL(/step=review/)
  await capture('review')
  await click('The items are correct')
  await assignAll(page, SAMPLE_SHARES)
  await capture('assign')
  await click('See who pays what')
  await expect(page).toHaveURL(/step=results/)
  await capture('results')
  expect(app.blockedHosts).toEqual([])
  expect(app.cspViolations).toEqual([])
})
