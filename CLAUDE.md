# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

```bash
npm run dev      # Start development server (http://localhost:3000)
npm run build    # Production build
npm run generate # Static site generation
npm run preview  # Preview production build
npm run test:e2e    # Browser tests (Playwright); run `npx playwright install chromium` one time first
npm run deps:check  # Lockfile, malware, signature, and audit checks (needs network)
```

## Project Architecture

**SplitBill** is an AI-powered bill splitting application built with Nuxt 4. It is a single-page wizard with 6 steps: start → photo → people → review → assign → results. The URL query `?step=` holds the step. The page `/privacy` is a second route.

Start shows no step count. Photo bills count Photo through Results as 1–5, so the first step shows "Step 1 of 5". Manual bills count People through Results as 1–4, so the first step shows "Step 1 of 4". `displayProgress` in `src/utils/steps.ts` derives both counts, and switches path when the user changes to manual entry.

The breakpoint is 1,024 px. Below 1,024 px (phones and tablets) each page stacks in one column. At 1,024 px and above, pages use their side-by-side layouts where they fit: Landing copy beside the table scene, Photo preview beside instructions, Review photo beside the editor, Assign photo, items and live totals, and Results list beside the sharing summary. The maximum width is 1,180 px with 18 px gutters.

### Key Design Decisions

- **One state object**: `src/app.vue` creates the bill with `createBillState()` and provides it. Components read it with `useBill()`. There is no external store. The state is in `app.vue`, so a change of route keeps the bill.
- **The step is in the URL**: `useStep()` reads and changes it. `resolveStep` (`src/utils/steps.ts`) returns the last open step when the requested step is not open. `restart()` clears the bill, and `leaveToStart()` only changes the URL. A page calls both.
- **Background AI processing**: The parse runs while the user adds names (`src/composables/receiptParse.ts`). The app ignores late replies from earlier parses.
- **No persistent storage**: No user accounts and no database. The bill is only in memory. The one stored value is `localStorage["umami.disabled"]`, only for "Off".
- **Design system**: A café receipt look scoped to `.bill-view`. The light theme uses a warm ivory canvas, cream paper, dark green ink, and a burnt red action, with Georgia headings, Satoshi body and controls, and right-aligned JetBrains Mono tabular amounts. Dark mode follows the system setting. The color tokens are in `src/assets/theme.css`. A paper receipt (`src/components/Receipt/Paper.vue`) keeps its lower torn edge, with dashed separators between sections and no top borders on headers, action areas, or paper. Person pastel colors show only on People and Assign; Results is neutral.

### Directory Structure

```
src/
├── app.vue                          # Creates the bill state and provides it
├── error.vue                        # Error page
├── pages/
│   ├── index.vue                    # Shows the page of the current step
│   └── privacy.vue                  # Privacy page with the off switch
├── components/
│   ├── Bill/                        # One page for each step, and the parts of the pages
│   ├── Person/Amounts.vue           # Live amount of each person on Assign
│   ├── Receipt/Paper.vue            # The paper receipt
│   ├── StepShell.vue                # Frame of a step: Back, step number, title, bottom area
│   ├── ConfirmDialog.vue            # Yes or no question
│   ├── CountSwitch.vue              # "Count my visits" switch
│   ├── Icon/                        # Inline SVG icons
│   └── ui/                          # shadcn-vue components
├── composables/
│   ├── useBill.ts                   # Bill state and actions
│   ├── useStep.ts                   # The step in the URL, and the leave warning
│   ├── receiptParse.ts              # Parse that can stop, try again, and time out
│   └── useVisitStats.ts             # Access to the statistics of the visit
├── plugins/
│   └── analytics.client.ts          # Loads the Umami tracker after hydration
├── assets/
│   ├── main.css                     # Tailwind CSS and the theme import
│   └── theme.css                    # Color, font, and radius tokens
├── server/
│   ├── api/
│   │   ├── index.ts                 # GET /api: status and date
│   │   └── parse/index.post.ts      # POST /api/parse: admission hook and handler
│   └── utils/
│       ├── parse-admission.ts       # onRequest hook: size check, busy check, rate limit
│       ├── parse-handler.ts         # Capped read, slot, OpenRouter call
│       ├── parse-limits.ts          # MAX_FILE_BYTES, MAX_REQUEST_BYTES
│       ├── parse-inflight.ts        # In-flight cap for parses
│       ├── read-capped-body.ts      # Byte-capped body read and multipart handoff
│       ├── client-ip.ts             # Rate limit key
│       ├── client-gone.ts           # Abort signal when the client disconnects
│       ├── rate-limit.ts            # In-memory sliding-window rate limit
│       └── receipt.ts               # Receipt schema (zod) with size caps
├── types/receipt.ts                 # Receipt type
└── utils/
    ├── split.ts                     # Split and tax math
    ├── receipt-check.ts             # Cleans a receipt, and compares the totals
    ├── assignments.ts               # Names and weights of the items
    ├── steps.ts                     # Conditions of each step
    ├── currency.ts                  # Locale, currency, and decimals
    ├── number-input.ts              # Number checks for the text fields
    ├── shrink-photo.ts              # Photo check, and the smaller JPEG
    ├── parse-request.ts             # Sends the photo to /api/parse
    ├── parse-error.ts               # Reason and message of each parse failure
    ├── share.ts                     # Share sheet and clipboard
    ├── share-text.ts                # Text that the user shares
    ├── analytics.ts                 # One rule for all sends, and the event queue
    ├── analytics-events.ts          # Typed events and ranges
    └── umami-filter.ts              # Keeps only safe campaign tags
public/
├── favicon.ico
├── robots.txt
└── scripts/umami.js                 # Local copy of the Umami tracker
e2e/                                 # Playwright tests
scripts/                             # Dependency check and smoke check
```

### Core Components

**AI Receipt Parsing** (`src/server/utils/parse-handler.ts`, routed by `src/server/api/parse/index.post.ts`):
- The browser accepts a JPEG, PNG, or WebP photo of up to 25 MB. It always makes a new JPEG of 4 megapixels or less, with no side above 4,096 px (`src/utils/shrink-photo.ts`). Never send the original file, because it can hold the location.
- The server limit for the file stays 10 MiB.
- Calls an OpenRouter vision model with structured JSON output and `provider: { zdr: true, data_collection: 'deny' }`
- Validates the multipart form data and the model reply with Zod
- Extracts: items (name, quantity, price), tax, total

**Step Frame** (`src/components/StepShell.vue`):
- Puts Back at the left, "Step N of M" at the right, then the heading.
- Keeps the main action in the bottom area. On phones it is sticky while not typing and while the window height is above 480 px. While typing, or at heights of 480 px or less, the controls scroll normally.
- On a step change, it scrolls to the top and focuses the heading. It keeps the safe area and measured scroll padding, and announces polite messages.

**Photo Viewer** (`src/components/Bill/PhotoThumb.vue`):
- Shared dialog pattern for Photo and Review. `enlarge` shows the full photo with an "Enlarge photo" control; without `enlarge` it shows a thumbnail that opens the dialog.
- The enlarged receipt scrolls inside its own labeled region, has a minimum width of 56 rem, and keeps keyboard focus inside the dialog. Close or Escape dismisses the dialog and returns focus to the trigger.
- Review keeps the edit draft and scroll position when the dialog closes. The image object URL is released on cleanup.

**Assignment and Summaries** (`src/components/Bill/Assign.vue`, `AssignItem.vue`, `WeightRows.vue`, `PersonReceipt.vue`):
- Below 1,024 px, bills with one to four people show all dishes open. From five people, at most one dish is open at a time, and the first unassigned dish opens.
- At 1,024 px and above, all dishes stay open in the middle column with live totals at the right.
- Across the breakpoint, the active dish, open share editor, and focused control stay. Transient editor state lives above the list that changes layout.
- Open and closed summaries use the allocated line amounts from `split.people[].lines`. Say "each" only when weights and rounded allocated amounts agree.
- Results shows one full receipt per person for up to four people. From five, one closed row per person opens independently. The sharing summary sits at the right on desktop and below the list on phones.

**Currency System** (`src/utils/currency.ts`):
- Gets the locale from the browser, and the currency from the region of the locale
- Formats with `Intl.NumberFormat`
- `currencyDigits` gives the decimals of each currency

**Splitting Algorithm** (`splitBill` in `src/utils/split.ts`):
- Calculates in whole minor units, with the decimals of the currency (largest remainder)
- Gives each person tax and service in proportion to their items
- A weight is 1 to 99. The weights of an item give the share of each person.
- The lines and the tax of a person add up to the total of that person

### Environment Variables

```env
OPENROUTER_API_KEY=your_key
COMPLETION_MODEL=qwen/qwen3-vl-8b-instruct  # Needs vision, structured output, and a zero-data-retention provider
UMAMI_WEBSITE_ID=your_id                    # Build-time default of runtimeConfig.public.umamiWebsiteId
# NUXT_PUBLIC_UMAMI_WEBSITE_ID=             # Run-time override; docker-compose maps UMAMI_WEBSITE_ID to it
# NUXT_PUBLIC_UMAMI_DOMAIN=                 # Domain that the tracker counts; default splitbill.wandana.dev
# RATE_LIMIT_PER_MIN=5
# RATE_LIMIT_PER_HOUR=20
# PARSE_MAX_INFLIGHT=3                      # Parses in flight at the same time; integer >= 1
# TRUST_PROXY=true                          # Behind nginx or on Vercel only; key on the rightmost X-Forwarded-For entry
```

### Technology Stack

- **Framework**: Nuxt 4 (Vue 3 Composition API, SSR enabled)
- **UI**: shadcn-vue (`reka-nova`) on Reka UI, Tailwind CSS 4
- **Validation**: Zod
- **Analytics**: Umami (cookie-free), local copy of the tracker in `public/scripts/umami.js`

### When Modifying Code

- State and actions go into `src/composables/useBill.ts`. UI goes into `src/components/Bill/`. Put pure logic in `src/utils/` and give it a `node:test` file.
- A file with a unit test imports its siblings with the `.ts` extension, and imports from `vue` explicitly. It uses no Nuxt auto-import.
- `ItemAssignments` is `Record<number, Record<number, number>>`: item index, then person index, then weight. Reindex it when you remove a person or a line.
- `src/components/ui/` has no auto-import. Import each component by its path, for example `@/components/ui/button`.
- Pass the result of `buttonVariants()` through `cn()`. `cva` only joins the classes, so two classes can conflict.
- shadcn-vue: use `npx shadcn-vue@2.9.0 add`, never `@latest`, and read each copied file. The command installs `@lucide/vue`. Remove that package again. The icons are in `src/components/Icon/`.
- A test or a script that opens the app must stub `/api/parse`. The server calls OpenRouter also with a dummy key. No test calls OpenRouter, Umami, or `splitbill.wandana.dev`.
- Browser tests use roles and visible names. The only `data-testid` values are `paper`, `bottom-area`, and `amounts`.
- When you change a file that `src/deploy-config.test.ts` checks, change the test too.
- Write UI copy and comments in Simplified Technical English.

### Layout and focus rules

- The breakpoint is 1,024 px. Below 1,024 px stack in one column; at 1,024 px and above use the side-by-side layouts where they fit.
- Keep one mounted editor per field. Do not render a second set of inputs for desktop.
- Reflow without losing focus, drafts, selections, or reading position.
- The main button stays enabled. A tap that cannot continue says what is missing and focuses the relevant field or item.
- Removing a person or a line keeps focus on a usable control.
- On every step change, focus the page heading. On dialog close, return focus to the trigger.
- Preserve the active dish, share editor, and focused control across the 1,024 px breakpoint.
- Record each layout capture only through the `e2e/journey.spec.ts` fixture tour. It captures the six views as test attachments and checks horizontal overflow at 740 × 360, 768, 1023, 1024, and the project width.

The five manual checks for UI changes are: keyboard only, real 200% browser zoom, both light and dark themes, forced colors, and reduced motion.

### UI rules

- Take colors from the tokens in `src/assets/theme.css`. Person pastel colors show only on People and Assign. Results is neutral. No top borders on headers, action areas, or paper.
- Text has a contrast of 4.5:1 or more. Control edges and the focus ring have 3:1 or more.
- Each control is 44 px high or more. The text of an input is 16 px or more.
- Do not disable a main button. A tap says what is missing and focuses the missing field or item.
- Light and dark follow `prefers-color-scheme`. There is no theme button and no `.dark` class.
- Keep visible focus rings and outlines for forced colors, and honor reduced motion.
- Limits: 20 people, 40 characters for a name, a weight of 1 to 99, and a photo of 25 MB.
- Put every bill screen under `.bill-view` so the receipt theme does not change Privacy or error pages.

### Analytics

- The events are a typed union in `src/utils/analytics-events.ts`. The data holds only fixed values and ranges.
- Never send a name, an item, an amount, or a file name to Umami.
- A new event also changes `src/pages/privacy.vue` and `e2e/privacy.spec.ts`.
- `src/plugins/analytics.client.ts` loads the tracker after hydration, only when the website id is set.

## Development & QA Baseline

QA scripts now exist — use them:

```bash
npm run typecheck    # nuxt typecheck (vue-tsc 3.x)
npx eslint .         # lint
npm test             # node:test unit tests (src/ and scripts/)
npm run test:e2e     # Playwright browser tests
npm run deps:check   # dependency checks (needs network)
npm run build        # production build (needs network: @nuxt/fonts downloads the fonts at build time)
```

Smoke check of the `/api/parse` admission on a built server. It sends only empty forms, so it never calls OpenRouter. Start a new server process for each run, because the rate limit stays in the process. Send the requests to the app directly, not through nginx.

```bash
PORT=3917 HOST=127.0.0.1 TRUST_PROXY=true OPENROUTER_API_KEY=dummy node .output/server/index.mjs &
scripts/smoke-parse-admission.sh http://127.0.0.1:3917   # PASS/FAIL per check; exit 0 when all pass
kill %1
```

Baseline on 2026-12-26:

- **Lint:** passes with 0 errors and 0 warnings.
- **Type check:** passes.
- **Unit tests:** Run `npm test` for the tests in `src/` and `scripts/`. `src/server/utils/parse-handler.test.ts` runs the full handler with a stubbed `fetch`. `src/deploy-config.test.ts` does string checks on the deploy files.
- **Browser tests:** Run `npm run test:e2e` for both `phone` and `desktop`. `e2e/journey.spec.ts` captures all six views as attachments and checks the guide phrases. The config builds the app and serves it on port 3918. On this WSL system, the start waits about 2 minutes, because a connection to a closed local port times out.
- **Build:** passes. It needs network, because `@nuxt/fonts` downloads the fonts.
- **`npm audit`:** 10 vulnerabilities (9 moderate, 1 high) from 24 advisories (22 `tar`, 2 `minimatch`). All are in build tools and in `scripts/audit-allowlist.json` until 2027-03-25. Do not use the downgrade that npm proposes.
- **Dependency check:** `npm run deps:check` passes.
- **Rate limiting and parse limits:** the h3 `onRequest` hook `parseAdmission` (`src/server/utils/parse-admission.ts`) on the `/api/parse` handler replaces the old global middleware. The hook runs only when the router selects the parse handler, so every spelling of the path (`/api/parse/`, `/%61pi/parse`) gets the same checks.
  - The hook order: 413 when the declared `Content-Length` is above `MAX_REQUEST_BYTES` (10 MiB + 64 KiB); 503 with `Retry-After: 5` when the in-flight cap is full; per-IP 429 (defaults 5/min, 20/hour; env `RATE_LIMIT_PER_MIN`/`RATE_LIMIT_PER_HOUR`).
  - The key is the socket IP. When `TRUST_PROXY=true`, the key is the **rightmost** `X-Forwarded-For` entry (`clientIp`). nginx overwrites `X-Forwarded-For` with `$remote_addr`.
  - The store sweep (`sweepRateLimitStore`) runs at most once per 60 s, and only when the store has more than 10k keys.
  - The handler (`createParseHandler` in `src/server/utils/parse-handler.ts`) reads the body with a byte cap (`readCappedBody`; 413 on overflow, also for a chunked body). Then it takes an in-flight slot (`PARSE_MAX_INFLIGHT`, default 3) and releases it in `finally`. A client that goes away aborts the OpenRouter `fetch`.
  - The 413 for an oversized body comes after the rest of the body is drained (at most 2 s). Unread bytes at the close make TCP send a reset, and the client can then lose the 413. Both 413 paths set `Connection: close`.
  - When the handler finds no free slot, it returns 503 and gives back the rate-limit budget (`refundParseAdmission`).
  - An OpenRouter call that takes longer than 30 s gives 504 with no `console.error`. The browser stops a parse after 60 s (`PARSE_TIMEOUT_MS` in `src/composables/useBill.ts`).
  - nginx adds `limit_req` with status 429 on the prefix `location /api/parse`, and `client_max_body_size 11m`.
- **Versions:** Nuxt 4.7.1, Vue 3.5.48, vue-router 5.7.5, Reka UI 2.12.0, zod 4.6.7, Tailwind CSS 4.3.5, TypeScript 6.0.3, vue-tsc 3.4.3, h3 1.15.11, Playwright 1.66.1. All versions in `package.json` are exact, and each one is 7 days old or more (`.npmrc`). TypeScript stays below 6.1. Do not add the package `nitro`. `h3` is a direct development package, because 6 server files import it. A major update of Nuxt needs a new lockfile.
- **Fonts:** `@nuxt/fonts` serves Satoshi and JetBrains Mono from the site, under `/_nuxt/fonts/`. The page makes no third-party font request. The build reads the font metrics from `cdn.fontshare.com`, and `scripts/font-retry.ts` tries again when a connection fails.
- **Security headers:** the 4 headers are in `nuxt.config.ts` (`$production.routeRules`). HSTS is in `nginx.conf`. `vercel.json` has the install command for Vercel. The production settings for Vercel are in `README.md`.

Conventions to preserve (from project constraints):

- **No new runtime dependencies.** The permitted exceptions are `reka-ui`, `cn`, `@vueuse/core`, and `class-variance-authority`. The development exceptions are `h3`, `@playwright/test`, `@axe-core/playwright`, and the packages of the build. Never add `@lucide/vue`, `shadcn-nuxt`, or `vaul-vue`.
- **Privacy-first / no persistent storage.** No database, no accounts, and no storage of the bill.
- Run `npm run deps:check` after each change of the lockfile. Do not keep the change when the check fails.
