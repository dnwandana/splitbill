import { defineConfig } from '@playwright/test'
import { ANSWERED_NO } from './e2e/consent-state.ts'

const FALSE_UMAMI_ID = '00000000-0000-4000-8000-000000000000'

export default defineConfig({
  testDir: './e2e',
  reporter: 'list',
  // Most tests are not about the consent, so they start with a stored "No".
  use: { reducedMotion: 'reduce', trace: 'retain-on-failure', storageState: ANSWERED_NO },
  projects: [
    {
      name: 'phone',
      use: {
        browserName: 'chromium',
        viewport: { width: 360, height: 740 },
        isMobile: true,
        hasTouch: true
      }
    },
    {
      name: 'desktop',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } }
    }
  ],
  webServer: {
    command: 'npm run build && node .output/server/index.mjs',
    url: 'http://127.0.0.1:3918',
    // An old server can serve an old build.
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      HOST: '127.0.0.1',
      PORT: '3918',
      OPENROUTER_API_KEY: 'e2e-false-key',
      COMPLETION_MODEL: 'e2e/false-model',
      UMAMI_WEBSITE_ID: FALSE_UMAMI_ID,
      NUXT_PUBLIC_UMAMI_WEBSITE_ID: FALSE_UMAMI_ID,
      NUXT_PUBLIC_UMAMI_DOMAIN: 'splitbill.wandana.dev'
    }
  }
})
