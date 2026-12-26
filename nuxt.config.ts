import tailwindcss from '@tailwindcss/vite'
import { retryFetch } from './scripts/font-retry'
import { THEME_SCRIPT } from './src/utils/theme'

// @nuxt/fonts reads the metrics of Satoshi with one attempt, so one lost connection stops the build.
globalThis.fetch = retryFetch(globalThis.fetch, 'cdn.fontshare.com')

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  ssr: true,
  srcDir: 'src',
  serverDir: 'src/server',
  modules: ['@nuxt/eslint', '@nuxt/fonts'],

  // node:test files import sibling modules with explicit .ts extensions
  // (required by Node's native TS test runner); allow that under noEmit typecheck
  typescript: {
    tsConfig: {
      compilerOptions: { allowImportingTsExtensions: true }
    }
  },
  nitro: {
    typescript: {
      tsConfig: {
        compilerOptions: { allowImportingTsExtensions: true }
      }
    }
  },

  css: ['~/assets/main.css'],

  // ui/ holds the shadcn-vue files. Each file imports them by path, so do not
  // register them. If Nuxt registers Button.vue and index.ts, it gives the warning NUXT_B3011.
  components: [{ path: '~/components', ignore: ['ui/**'] }],

  vite: {
    plugins: [tailwindcss()]
  },

  fonts: {
    families: [
      { name: 'Satoshi', weights: [400, 500, 700], styles: ['normal'] },
      { name: 'JetBrains Mono', weights: [400, 500, 700], styles: ['normal'] }
    ]
  },

  // The dev server needs inline code and a WebSocket, so the policy is for production only.
  $production: {
    routeRules: {
      '/**': {
        headers: {
          'Content-Security-Policy':
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://gateway.umami.is; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
          'X-Frame-Options': 'SAMEORIGIN',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin'
        }
      }
    }
  },

  // analytics
  runtimeConfig: {
    public: {
      // Build-time default.
      // NUXT_PUBLIC_UMAMI_WEBSITE_ID overrides it at run time.
      umamiWebsiteId: process.env.UMAMI_WEBSITE_ID || '',
      // NUXT_PUBLIC_UMAMI_DOMAIN overrides it at run time.
      // The tracker counts only on this domain.
      umamiDomain: 'splitbill.wandana.dev'
    }
  },

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      link: [
        { rel: 'icon', type: 'image/svg+xml', sizes: 'any', href: '/favicon.svg' }
      ],
      // Sets the saved theme before the first paint. The default position of the entry is the head.
      script: [{ key: 'theme', textContent: THEME_SCRIPT }],
      // viewport-fit=cover sets env(safe-area-inset-bottom) for the bottom area
      viewport: 'width=device-width, initial-scale=1, viewport-fit=cover'
    }
  }
})
