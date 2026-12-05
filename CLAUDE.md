# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

```bash
npm run dev      # Start development server (http://localhost:3000)
npm run build    # Production build
npm run generate # Static site generation
npm run preview  # Preview production build
```

## Project Architecture

**SplitBill** is an AI-powered bill splitting application built with Nuxt 4. It is a single-page wizard with 6 steps: landing → upload → participants → review → assign → results.

### Key Design Decisions

- **One composable for the state**: `src/pages/index.vue` is a thin page shell. It creates the state once with `createSplitBillState()` and provides it. Each step component in `src/components/Step/` gets the state with `useSplitBill()`. `src/composables/useSplitBill.ts` holds all the wizard state, the actions, and the split logic. There is no external store.
- **Background AI processing**: Receipt parsing via OpenRouter happens asynchronously while users continue through the workflow.
- **No persistent storage**: Privacy-first design with no user accounts or database. All state is in-memory.
- **Editorial design system**: Custom CSS with sophisticated animations and typography (serif/sans/mono) for a premium feel.

### Directory Structure

```
src/
├── app.vue                          # Root component; adds the Umami script when the id is set
├── pages/
│   └── index.vue                    # Page shell that renders the step components
├── components/
│   ├── Step/                        # One component for each wizard step
│   └── Icon/                        # Inline SVG icons
├── composables/
│   ├── useSplitBill.ts              # Wizard state, actions, and split logic
│   └── useAnalytics.ts              # Umami analytics integration
├── server/
│   ├── api/
│   │   └── parse/
│   │       └── index.post.ts        # AI receipt parsing route (admission hook + handler)
│   └── utils/
│       ├── parse-admission.ts       # onRequest hook: size check, busy check, rate limit
│       ├── parse-handler.ts         # Parse handler: capped read, slot, OpenRouter call
│       ├── parse-limits.ts          # MAX_FILE_BYTES, MAX_REQUEST_BYTES
│       ├── parse-inflight.ts        # In-flight cap for parses (PARSE_MAX_INFLIGHT)
│       ├── read-capped-body.ts      # Byte-capped body read and multipart handoff
│       ├── client-ip.ts             # Rate-limit key (rightmost X-Forwarded-For entry)
│       ├── client-gone.ts           # Abort signal when the client disconnects
│       ├── rate-limit.ts            # In-memory sliding-window rate limit
│       └── receipt.ts               # Receipt schema (zod) with size caps
├── types/
│   └── receipt.ts                   # Receipt type
└── utils/
    ├── currency.ts                  # Locale/currency detection (30+ currencies)
    ├── split.ts                     # Split and tax math
    ├── assignments.ts               # Assignment re-index and blank-participant prune
    ├── parse-error.ts               # Client message for a parse error, by status code
    └── number-input.ts              # Finite, capped number checks for item and tax edits
```

### Core Components

**AI Receipt Parsing** (`src/server/utils/parse-handler.ts`, routed by `src/server/api/parse/index.post.ts`):
- Uses OpenRouter's vision models with structured JSON output
- Validates multipart form data with Zod
- Supports JPEG, PNG, WebP up to 10MB
- Extracts: items (name, quantity, price), tax, total

**Currency System** (`src/utils/currency.ts`):
- Auto-detects locale from browser (`navigator.language`)
- Maps regions to currencies (EUR regions handled separately)
- Formats using `Intl.NumberFormat` with fallback to USD

**Splitting Algorithm** (`src/utils/split.ts`, used by `src/composables/useSplitBill.ts`):
- Proportional tax allocation based on each participant's assigned items
- Supports quantity-based sharing (e.g., 3 people split 1 appetizer)
- Real-time calculation updates as assignments change

### Environment Variables

```env
OPENROUTER_API_KEY=your_key
COMPLETION_MODEL=qwen/qwen3-vl-8b-instruct  # Must support vision + structured output
UMAMI_WEBSITE_ID=your_id                    # Build-time default of runtimeConfig.public.umamiWebsiteId
# NUXT_PUBLIC_UMAMI_WEBSITE_ID=             # Run-time override; docker-compose maps UMAMI_WEBSITE_ID to it
# RATE_LIMIT_PER_MIN=5
# RATE_LIMIT_PER_HOUR=20
# PARSE_MAX_INFLIGHT=3                      # Parses in flight at the same time; integer >= 1
# TRUST_PROXY=true                          # Behind nginx only; key on the rightmost X-Forwarded-For entry
```

### Technology Stack

- **Framework**: Nuxt 4 (Vue 3 Composition API, SSR enabled)
- **UI**: @nuxt/ui components + custom editorial CSS
- **Validation**: Zod for API validation
- **Styling**: TailwindCSS
- **Analytics**: Umami (cookie-free)

### When Modifying Code

- Most changes go into `src/composables/useSplitBill.ts` (state and logic) or a step component in `src/components/Step/` (UI). Put pure logic in `src/utils/` and give it a `node:test` file.
- The `itemAssignments` ref uses `Record<number, Record<number, number>>` structure: outer key = item index, inner key = participant index, value = quantity
- Tax is distributed proportionally based on each participant's `itemsTotal` vs overall `subtotal`
- Analytics events are tracked at step boundaries using the `useAnalytics` composable

## Development & QA Baseline

QA scripts now exist — use them:

```bash
npm run typecheck    # nuxt typecheck (requires vue-tsc devDep — pinned to 2.x, see below)
npx eslint .         # lint
npm test             # node:test unit suites (see "Tests" below)
npm run build        # production build (needs network: @nuxt/fonts downloads the fonts at build time)
```

Smoke check of the `/api/parse` admission on a built server. It sends only empty forms, so it never calls OpenRouter. Start a new server process for each run, because the rate limit stays in the process. Send the requests to the app directly, not through nginx.

```bash
PORT=3917 HOST=127.0.0.1 TRUST_PROXY=true OPENROUTER_API_KEY=dummy node .output/server/index.mjs &
scripts/smoke-parse-admission.sh http://127.0.0.1:3917   # PASS/FAIL per check; exit 0 when all pass
kill %1
```

Baseline after the 2026-06-22 audit remediation:

- **Lint:** passes — 0 errors, 0 warnings.
- **Type check:** **passes** (exit 0). Enabled by adding `@types/node` + `vue-tsc` devDeps and `allowImportingTsExtensions` in **both** `typescript.tsConfig` and `nitro.typescript.tsConfig` (the latter is needed for the server tsconfig). `vue-tsc` is pinned to **`^2.2.12`** — v3.x is incompatible (its `@vue/language-core` probes a `vue-router/volar` subpath).
- **Tests:** `node:test` suites for the pure logic and the deploy config — `src/utils/{split,assignments,number-input,parse-error}.test.ts`, `src/server/utils/{receipt,rate-limit,client-ip,client-gone,parse-admission,parse-handler,parse-inflight,read-capped-body}.test.ts`, and `src/deploy-config.test.ts` (130 tests). `parse-handler.test.ts` runs the full handler with a stubbed `fetch`. `src/deploy-config.test.ts` does string checks on `nginx.conf`, `docker-compose.yml`, `docker-compose.local.yml`, `Dockerfile`, `.dockerignore`, `.env.example`, `nuxt.config.ts`, and `src/app.vue`. The split/tax math is deduped into `src/utils/split.ts` (`computeSplit` + `allocateRoundedTotals`), used by both `participantTotals` and `calculateSplit`.
- **Build:** passes; main chunk still dominated by `@nuxt/ui` (used only for `<UApp>`; lighter-weight replacement deferred).
- **`npm audit`:** 1 low (Windows-only dev esbuild; only a forbidden major bump would clear it). Was 36 (2 critical, 18 high).
- **Rate limiting and parse limits:** the h3 `onRequest` hook `parseAdmission` (`src/server/utils/parse-admission.ts`) on the `/api/parse` handler replaces the old global middleware. The hook runs only when the router selects the parse handler, so every spelling of the path (`/api/parse/`, `/%61pi/parse`) gets the same checks.
  - The hook order: 413 when the declared `Content-Length` is above `MAX_REQUEST_BYTES` (10 MiB + 64 KiB); 503 with `Retry-After: 5` when the in-flight cap is full; per-IP 429 (defaults 5/min, 20/hour; env `RATE_LIMIT_PER_MIN`/`RATE_LIMIT_PER_HOUR`).
  - The key is the socket IP. When `TRUST_PROXY=true`, the key is the **rightmost** `X-Forwarded-For` entry (`clientIp`). nginx overwrites `X-Forwarded-For` with `$remote_addr`.
  - The store sweep (`sweepRateLimitStore`) runs at most once per 60 s, and only when the store has more than 10k keys.
  - The handler (`createParseHandler` in `src/server/utils/parse-handler.ts`) reads the body with a byte cap (`readCappedBody`; 413 on overflow, also for a chunked body). Then it takes an in-flight slot (`PARSE_MAX_INFLIGHT`, default 3) and releases it in `finally`. A client that goes away aborts the OpenRouter `fetch`.
  - The 413 for an oversized body comes after the rest of the body is drained (at most 2 s). Unread bytes at the close make TCP send a reset, and the client can then lose the 413. Both 413 paths set `Connection: close`.
  - When the handler finds no free slot, it returns 503 and gives back the rate-limit budget (`refundParseAdmission`).
  - An OpenRouter call that takes longer than 30 s gives 504 with no `console.error`.
  - nginx adds `limit_req` with status 429 on the prefix `location /api/parse`, and `client_max_body_size 11m`.
- **Versions:** Nuxt 4, **@nuxt/ui 4.x**, **vue-router 5.x**, zod 4.x, vue 3.5.x (majors applied 2026-06-22).
- **Fonts:** `@nuxt/fonts` (added by `@nuxt/ui`) self-hosts JetBrains Mono, Playfair Display, and Satoshi under `/_fonts/`. The page makes no third-party font request, and the CSP has no font host. The build still downloads the font files (needs network).

Conventions to preserve (from project constraints): **no new runtime dependencies** (devDep exceptions: `@types/node`, `vue-tsc`) and **privacy-first / no persistent storage** (no DB, no accounts, in-memory state only).
