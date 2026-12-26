import { Buffer } from 'node:buffer'
import { test as base, expect } from '@playwright/test'
import type { Route } from '@playwright/test'
import type { Receipt } from '../src/types/receipt.ts'

export interface ParseReply {
  receipt?: Receipt
  status?: number
  delayMs?: number
  abort?: boolean
}

export interface UmamiSend {
  type: string
  payload: Record<string, unknown>
}

export interface AppFixture {
  open(path?: string): Promise<void>
  /** Starts again at the first reply. The last reply repeats. */
  replyWith(...replies: ParseReply[]): void
  /** Counts all parse calls of the test. */
  parseCalls(): number
  umami: UmamiSend[]
  cspViolations: string[]
  blockedHosts: string[]
}

export const sampleReceipt: Receipt = {
  items: [
    { name: 'Nasi Goreng Special', quantity: 2, price: 45 },
    { name: 'Chicken Satay', quantity: 1, price: 38 },
    { name: 'Iced Lemon Tea', quantity: 3, price: 12 },
    { name: 'Fried Tofu', quantity: 1, price: 24 }
  ],
  tax: 18.8,
  total: 206.8
}

export const samplePhoto = {
  name: 'receipt.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAADAAAABAAQAAAAB0W8nrAAAAEElEQVR4nGP4DwYMo9TQpADFUn6QwEDgMAAAAABJRU5ErkJggg==',
    'base64'
  )
}

// The pages get the production origin. The local server gives the answers.
const ORIGIN = 'https://splitbill.wandana.dev'
const LOCAL = 'http://127.0.0.1:3918'

export const test = base.extend<{ app: AppFixture }>({
  app: async ({ page }, use) => {
    const umami: UmamiSend[] = []
    const cspViolations: string[] = []
    const blockedHosts: string[] = []
    let replies: ParseReply[] = [{}]
    let next = 0
    let calls = 0

    await page.exposeFunction('recordCspViolation', (violation: string) => {
      cspViolations.push(violation)
    })
    await page.addInitScript(() => {
      const { recordCspViolation } = window as unknown as {
        recordCspViolation: (violation: string) => void
      }
      document.addEventListener('securitypolicyviolation', (event) => {
        recordCspViolation(`${event.effectiveDirective} ${event.blockedURI}`)
      })
    })

    // Playwright uses the last matching route first.
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== ORIGIN) {
        blockedHosts.push(url.host)
        return route.abort()
      }
      // The answer keeps the headers of the app.
      const response = await route.fetch({
        url: LOCAL + url.pathname + url.search,
        maxRedirects: 0
      })
      await route.fulfill({ response })
    })

    await page.route('https://gateway.umami.is/**', async (route) => {
      if (route.request().method() === 'POST') {
        umami.push(route.request().postDataJSON() as UmamiSend)
      }
      await route.fulfill({
        json: { cache: 'e2e' },
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*'
        }
      })
    })

    const answer = async (route: Route, reply: ParseReply) => {
      const { receipt = sampleReceipt, status = 200 } = reply
      if (reply.abort) return route.abort()
      if (status !== 200) {
        return route.fulfill({ status, json: { statusCode: status } })
      }
      await route.fulfill({ json: { message: 'OK', data: { receipt } } })
    }

    await page.route(`${ORIGIN}/api/parse`, async (route) => {
      const reply = replies[Math.min(next, replies.length - 1)] ?? {}
      next += 1
      calls += 1
      if (reply.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, reply.delayMs))
      }
      // The page can stop its request during the delay.
      await answer(route, reply).catch(() => {})
    })

    await use({
      async open(path = '/') {
        await page.goto(ORIGIN + path)
        // A click before the hydration does nothing.
        await page.waitForFunction(
          () =>
            (
              window as unknown as {
                useNuxtApp?: () => { isHydrating?: boolean }
              }
            ).useNuxtApp?.().isHydrating === false
        )
      },
      replyWith(...list) {
        replies = list
        next = 0
      },
      parseCalls: () => calls,
      umami,
      cspViolations,
      blockedHosts
    })

    await page.unrouteAll({ behavior: 'ignoreErrors' })
  }
})

export { expect }
