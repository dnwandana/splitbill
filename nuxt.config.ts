// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  ssr: true,
  srcDir: 'src',
  serverDir: 'src/server',
  modules: ['@nuxt/eslint', '@nuxt/ui'],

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

  // nuxt ui
  css: ['~/assets/main.css'],

  // analytics
  runtimeConfig: {
    public: {
      // Build-time default.
      // NUXT_PUBLIC_UMAMI_WEBSITE_ID overrides it at run time.
      umamiWebsiteId: process.env.UMAMI_WEBSITE_ID || ''
    }
  },

  app: {
    head: {
      htmlAttrs: { lang: 'en' }
    }
  }
})
