import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import {
  addPeople,
  assignAll,
  choosePhoto,
  openAssign,
  openResults,
  SAMPLE_SHARES
} from './walk'

test.use({ viewport: { width: 360, height: 740 } })

/** Replaces the share sheet and the clipboard. Call it before the app opens. */
async function fakeShare(
  page: Page,
  share: 'ok' | 'abort' | 'none',
  copy: 'ok' | 'blocked'
) {
  await page.addInitScript(
    ([share, copy]) => {
      const sent: string[] = []
      Object.assign(window, { sent })
      const sheet = async (data: ShareData) => {
        if (share === 'abort') throw new DOMException('closed', 'AbortError')
        sent.push(`sheet:${data.text}`)
      }
      const writeText = async (text: string) => {
        if (copy === 'blocked')
          throw new DOMException('blocked', 'NotAllowedError')
        sent.push(`copy:${text}`)
      }
      Object.defineProperty(navigator, 'share', {
        value: share === 'none' ? undefined : sheet
      })
      Object.defineProperty(navigator, 'clipboard', { value: { writeText } })
    },
    [share, copy] as const
  )
}
const sent = (page: Page) =>
  page.evaluate(() => (window as unknown as { sent: string[] }).sent)

const ALL = `Bill split, $206.80 with tax and service

Ana: $62.70
Ben: $104.50
Chloe: $39.60

Split with splitbill.wandana.dev`
const ANA = `Ana, your share is $62.70

Nasi Goreng Special (1/2): $45.00
Iced Lemon Tea (1/3): $12.00
Tax and service: $5.70`

test('shares with the sheet', async ({ app, page }) => {
  await fakeShare(page, 'ok', 'ok')
  await openResults(app, page)
  await page.getByRole('button', { name: 'Share with everyone' }).click()
  await page.getByRole('button', { name: 'Send to Ana' }).click()
  await expect.poll(() => sent(page)).toEqual([`sheet:${ALL}`, `sheet:${ANA}`])
  await expect(page.getByText('Copied')).toHaveCount(0)
})

test('copies when there is no sheet, and shows "Copied" for 2 s', async ({
  app,
  page
}) => {
  await fakeShare(page, 'none', 'ok')
  await openResults(app, page)
  await page.getByRole('button', { name: 'Share with everyone' }).click()
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Copied')
  await expect(
    page.getByRole('button', { name: 'Share with everyone' })
  ).toBeVisible({ timeout: 4000 })
  await page.getByRole('button', { name: 'Copy the text' }).click()
  await expect.poll(() => sent(page)).toEqual([`copy:${ALL}`, `copy:${ALL}`])
})

test('a closed sheet does nothing', async ({ app, page }) => {
  await fakeShare(page, 'abort', 'ok')
  await openResults(app, page)
  await page.getByRole('button', { name: 'Share with everyone' }).click()
  await expect(page.getByText('Copied')).toHaveCount(0)
  expect(await sent(page)).toEqual([])
  await page.getByRole('button', { name: 'Split another bill' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('with both ways blocked, the text is selected in a field', async ({
  app,
  page
}) => {
  await fakeShare(page, 'none', 'blocked')
  await openResults(app, page)
  await page.getByRole('button', { name: 'Send to Ana' }).click()
  const field = page.getByLabel('Copy this text')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue(ANA)
  await expect(field).toHaveAttribute('readonly', '')
  expect(
    await field.evaluate(
      (e: HTMLTextAreaElement) => e.selectionEnd - e.selectionStart
    )
  ).toBe(ANA.length)
})

test('"Split another bill" asks only when nothing was shared', async ({
  app,
  page
}) => {
  await fakeShare(page, 'ok', 'ok')
  await openResults(app, page)
  await page.getByRole('button', { name: 'Split another bill' }).click()
  const dialog = page.getByRole('dialog', { name: 'Split another bill?' })
  await expect(dialog).toContainText(
    'You did not share this bill. The names, the items, and the amounts go away.'
  )
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/step=results/)
  await page.getByRole('button', { name: 'Share with everyone' }).click()
  await expect.poll(async () => (await sent(page)).length).toBe(1)
  await page.getByRole('button', { name: 'Split another bill' }).click()
  await expect(page).not.toHaveURL(/step=/)
  await expect(page.getByText('Choose a photo', { exact: true })).toBeVisible()
  await expect(page.getByText('Continue your bill')).toHaveCount(0)
})

for (const label of ['Copy the text', 'Share with everyone']) {
  test('old completion after replacement: ' + label, async ({ app, page }) => {
    await page.addInitScript(() => {
      const pending = () =>
        new Promise<void>((resolve) =>
          Object.assign(window, { finishOld: resolve })
        )
      Object.defineProperty(navigator, 'share', { value: pending })
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: pending }
      })
    })
    await openResults(app, page)
    const button = (name: string) =>
      page.getByRole('button', { name, exact: true })
    await button(label).click()
    await button('Split another bill').click()
    await button('Start a new bill').click()
    await choosePhoto(page)
    await button('Use this photo').click()
    await addPeople(page, ['Ana', 'Ben', 'Chloe'])
    await expect(page.getByRole('progressbar')).toHaveCount(0)
    await button('Check the items').click()
    await button('The items are correct').click()
    await assignAll(page, SAMPLE_SHARES)
    await button('See who pays what').click()
    await expect(button('Split another bill')).toBeVisible()
    await page.evaluate(() =>
      (window as unknown as { finishOld(): void }).finishOld()
    )
    await expect(page.getByRole('status')).not.toHaveText('Copied')
    await button('Split another bill').click()
    await expect(
      page.getByRole('dialog', { name: 'Split another bill?' })
    ).toBeVisible()
  })
}

test('names with emoji, RTL text, and HTML characters show as typed', async ({
  app,
  page
}) => {
  await fakeShare(page, 'ok', 'ok')
  const [chef, dana, html] = ['👩‍🍳 Ana', 'דנה', '<b>Ben</b> & "Co"']
  await openAssign(app, page, [chef, dana, html])
  await page.goBack()
  await page.goBack()
  for (const [i, name] of [chef, dana, html].entries()) {
    await expect(page.getByLabel(`Name of person ${i + 1}`)).toHaveValue(name)
  }
  await page.getByRole('button', { name: 'Check the items' }).click()
  await page.getByRole('button', { name: 'The items are correct' }).click()
  await assignAll(page, {
    'Nasi Goreng Special': [chef, html],
    'Chicken Satay': [html],
    'Iced Lemon Tea': [chef, dana, html],
    'Fried Tofu': [dana]
  })
  for (const name of [chef, dana, html])
    await expect(page.getByTestId('amounts')).toContainText(name)
  await page.getByRole('button', { name: 'See who pays what' }).click()
  for (const name of [chef, dana, html]) {
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(
      page.getByRole('button', { name: `Send to ${name}` })
    ).toBeVisible()
  }
  await expect(page.locator('main b').filter({ hasText: /^Ben$/ })).toHaveCount(
    0
  )
  await page.getByRole('button', { name: 'Share with everyone' }).click()
  await expect
    .poll(async () => (await sent(page))[0])
    .toContain(`${chef}: $62.70\n${dana}: $39.60\n${html}: $104.50`)
})
