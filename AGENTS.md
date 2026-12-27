# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## Commands

Use npm only. The protection rules in `.npmrc` are npm rules. Node.js is `^24.15.0`, and npm is 11.17 or later.

```bash
npm run dev          # Development server (http://localhost:3000)
npm run build        # Production build (needs network: @nuxt/fonts downloads the fonts)
npm run generate     # Static site generation (no /api/parse)
npm run preview      # Preview the production build
npm run typecheck    # nuxt typecheck (vue-tsc 3.x)
npx eslint .         # Lint
npm test             # node:test unit tests in src/ and scripts/
npm run test:e2e     # Playwright browser tests, projects `phone` and `desktop`
npm run deps:check   # Lockfile, malware, signature, and audit checks (needs network)
```

Run one test:

```bash
node --test src/utils/split.test.ts                       # One unit test file
node --test --test-name-pattern="tax" src/utils/split.test.ts  # One unit test by name
npm run test:e2e -- e2e/assign.spec.ts                    # One browser test file
npm run test:e2e -- --project=phone -g "six layouts"      # One project, one test by title
```

Notes on the browser tests:

- Run `npx playwright install chromium` one time before the first run.
- The Playwright config builds the app and serves it on port 3918. It does not use an old server.
- On this WSL system, the start waits about 2 minutes, because a connection to a closed local port times out.
- `npm run test:e2e -- e2e/journey.spec.ts` records the six layout captures as test attachments in `test-results/`.

Smoke check of the `/api/parse` admission on a built server. It sends only empty forms, so it never calls OpenRouter. Start a new server process for each run, because the rate limit stays in the process. Send the requests to the app directly, not through nginx.

```bash
PORT=3917 HOST=127.0.0.1 TRUST_PROXY=true OPENROUTER_API_KEY=dummy node .output/server/index.mjs &
scripts/smoke-parse-admission.sh http://127.0.0.1:3917   # PASS/FAIL per check; exit 0 when all pass
kill %1
```

## Architecture

**SplitBill** is an AI-powered bill splitting application built with Nuxt 4 (Vue 3 Composition API, SSR enabled). The UI uses shadcn-vue (`reka-nova`) on Reka UI with Tailwind CSS 4. Zod validates the data. Umami (cookie-free) counts a visit only after the visitor selects "Yes".

### Wizard and steps

- The app is a single-page wizard with 6 steps: start → photo → people → review → assign → results. The page `/privacy` is a second route.
- The URL query `?step=` holds the step. `useStep()` (`src/composables/useStep.ts`) reads and changes it.
- `resolveStep` (`src/utils/steps.ts`) returns the last open step when the requested step is not open. A step opens only when the bill has the data that the step needs.
- `restart()` clears the bill, and `leaveToStart()` only changes the URL. A page calls both.
- Start shows no step count. Photo bills count Photo through Results as 1–5, so the first step shows "Step 1 of 5". Manual bills count People through Results as 1–4, so the first step shows "Step 1 of 4". `displayProgress` in `src/utils/steps.ts` derives both counts, and switches path when the user changes to manual entry.
- `src/pages/index.vue` shows the page of the current step. The step pages are in `src/components/Bill/`. `src/components/StepShell.vue` is the frame of each step.

### State

- `src/app.vue` creates the bill with `createBillState()` (`src/composables/useBill.ts`) and provides it. Components read it with `useBill()`. There is no external store. The state is in `app.vue`, so a change of route keeps the bill.
- The bill is only in memory. There are no user accounts and no database. `localStorage` holds the stored values:
  - `splitbill.consent`, only with the value `yes` for "Yes"
  - `umami.disabled`, with the value `1` for "No"
  - `splitbill.theme`, only for Light or Dark
- `umami.disabled` has priority over `splitbill.consent`. Each answer writes its own key first, and then removes the other key. The tracker and the earlier releases obey `umami.disabled` too.
- `createAnalytics` (`src/utils/analytics.ts`) has four states: `ask`, `yes`, `no`, and `blocked`. The bar, the switch, and the plugin share the state through `useVisitStats()` (`src/composables/useVisitStats.ts`).
- `ItemAssignments` is `Record<number, Record<number, number>>`: item index, then person index, then weight. Reindex it when you remove a person or a line.
- The pure rules are in `src/utils/`, and each file has a `node:test` file.

### Receipt parse

The browser side:

- The browser accepts a JPEG, PNG, or WebP photo of up to 25 MB. It always makes a new JPEG of 4 megapixels or less, with no side above 4,096 px (`src/utils/shrink-photo.ts`). Never send the original file, because it can hold the location.
- The parse runs while the user adds names (`src/composables/receiptParse.ts`). The app ignores late replies from earlier parses.
- The browser stops a parse after 60 s (`PARSE_TIMEOUT_MS` in `src/composables/useBill.ts`).

The server side (`POST /api/parse`, routed by `src/server/api/parse/index.post.ts`):

- The h3 `onRequest` hook `parseAdmission` (`src/server/utils/parse-admission.ts`) runs only when the router selects the parse handler. Thus every spelling of the path (`/api/parse/`, `/%61pi/parse`) gets the same checks.
- The hook order:
  1. 413 when the declared `Content-Length` is above `MAX_REQUEST_BYTES` (10 MiB + 64 KiB).
  2. 503 with `Retry-After: 5` when the in-flight cap is full.
  3. Per-IP 429 (defaults 5/min and 20/hour; env `RATE_LIMIT_PER_MIN` and `RATE_LIMIT_PER_HOUR`).
- The rate limit key is the socket IP. When `TRUST_PROXY=true`, the key is the **rightmost** `X-Forwarded-For` entry (`clientIp`). nginx overwrites `X-Forwarded-For` with `$remote_addr`.
- The store sweep (`sweepRateLimitStore`) runs at most once per 60 s, and only when the store has more than 10k keys.
- The handler (`createParseHandler` in `src/server/utils/parse-handler.ts`) reads the body with a byte cap (`readCappedBody`; 413 on overflow, also for a chunked body). The server limit for the file stays 10 MiB.
- The handler then takes an in-flight slot (`PARSE_MAX_INFLIGHT`, default 3) and releases it in `finally`. When it finds no free slot, it returns 503 and gives back the rate-limit budget (`refundParseAdmission`).
- The 413 for an oversized body comes after the rest of the body is drained (at most 2 s). Unread bytes at the close make TCP send a reset, and the client can then lose the 413. Both 413 paths set `Connection: close`.
- The handler calls an OpenRouter vision model with structured JSON output and `provider: { zdr: true, data_collection: 'deny' }`. Zod validates the multipart form data and the model reply (`src/server/utils/receipt.ts`). The reply holds items (name, quantity, price), tax, and total.
- A client that goes away aborts the OpenRouter `fetch`. An OpenRouter call that takes longer than 30 s gives 504 with no `console.error`.
- nginx adds `limit_req` with status 429 on the prefix `location /api/parse`, and `client_max_body_size 11m`.

### Split and currency

- `splitBill` in `src/utils/split.ts` calculates in whole minor units, with the decimals of the currency (largest remainder).
- Each person gets tax and service in proportion to their items.
- A weight is 1 to 99. The weights of an item give the share of each person.
- The lines and the tax of a person add up to the total of that person.
- `src/utils/currency.ts` gets the locale from the browser, and the currency from the region of the locale. It formats with `Intl.NumberFormat`. `currencyDigits` gives the decimals of each currency.

### Layout

- The breakpoint is 1,024 px, which is `64rem`. In a media query for this breakpoint, write `64rem`, because `lg:` also uses `rem`. Below 1,024 px (phones and tablets) each page stacks in one column.
- At 1,024 px and above, pages use their side-by-side layouts where they fit: Landing copy beside the table scene, Photo beside the hint, the notice, and both buttons, Review photo beside the editor, Assign photo, items and live totals, and Results list beside the sharing summary.
- At 1,024 px and above, People, and Review with no photo, use one centered column of `40rem` at most. Review with no photo keeps this limit also below 1,024 px.
- The gap between columns is 24 px on each step after Start. On Start it is 36 px.
- The maximum width is 1,180 px with 18 px gutters.

**Step Frame** (`src/components/StepShell.vue`):

- Puts Back at the left edge of the frame, "Step N of M" at the right edge, then the heading. At 1,024 px and above, the heading is in the center.
- Owns the desktop grid. A page gives its photo to the slot `side`, and sets the column width with the prop `side` (`fit`, `equal`, or `fixed`). The prop `narrow` gives the `40rem` column.
- Keeps the main action in the bottom area. On phones it is sticky while not typing and while the window height is above 480 px. While typing, or at heights of 480 px or less, the controls scroll normally.
- At 1,024 px and above, the main action follows the content in the content column. It is sticky at the window bottom only when the page is longer than the window. On Results, `bottom="aside"` puts it at the top of the summary column.
- On a step change, it scrolls to the top and focuses the heading. It keeps the safe area and measured scroll padding, and announces polite messages.
- While the consent bar shows, the bottom area sticks at `var(--consent-h, 0px)` above the window bottom. The scroll padding and the maximum height of the live totals on Assign also use this value.
- Shows a small "Privacy" link after the content, on each step except Photo. The notice of Photo has its own link.

**Consent Bar** (`src/components/ConsentBar.vue`):

- `src/app.vue` shows it after the page, only with a website id and only in the state `ask`. The server renders no bar. The error page has no bar.
- It is sticky at the window bottom, in the page flow. It is `static` in these cases:
  - on Start and Privacy, in a window of `30rem` (480 px) or less
  - on a step, in a window of `40rem` (640 px) or less
  - while the visitor types (`useTyping()`)
- It publishes its height as `--consent-h` on `<html>`. The value is `0px` when the bar is `static`. With no bar, the property is absent.
- It must not cover a control. Both buttons look the same, and the bar takes no focus when it shows.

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

### Design system

- A café receipt look scoped to `.bill-view`. Put every bill screen under `.bill-view` so the receipt theme does not change Privacy or error pages.
- The light theme uses a warm ivory canvas, cream paper, dark green ink, and a burnt red action. Headings use Georgia. Body and controls use Satoshi. Amounts use right-aligned JetBrains Mono tabular figures.
- The color tokens are in `src/assets/theme.css`. Take colors from these tokens.
- Light and dark follow `prefers-color-scheme` by default. The theme control (`src/components/ThemeSelect.vue`, on Start and Privacy) sets `data-theme="light"` or `data-theme="dark"` on `<html>`. "System" removes the attribute. There is no `.dark` class.
- The tokens use `light-dark()`, and `color-scheme` is set only in `src/assets/theme.css`. An inline script in the head sets the saved theme before the first paint.
- A paper receipt (`src/components/Receipt/Paper.vue`) keeps its lower torn edge, with dashed separators between sections. No top borders on headers, action areas, or paper.
- A paper receipt holds only bill data or the content of the Privacy page. A notice is plain text outside the paper.
- Person pastel colors show only on People and Assign. Results is neutral.
- `@nuxt/fonts` serves Satoshi and JetBrains Mono from the site, under `/_nuxt/fonts/`. The page makes no third-party font request. The build reads the font metrics from `cdn.fontshare.com`, and `scripts/font-retry.ts` tries again when a connection fails.

### Analytics

- The events are a typed union in `src/utils/analytics-events.ts`. The data holds only fixed values and ranges.
- Never send a name, an item, an amount, or a file name to Umami.
- A new event also changes `src/pages/privacy.vue` and `e2e/privacy.spec.ts`.
- `src/plugins/analytics.client.ts` loads the tracker after hydration, only when the website id is set and the state is `yes`. The tracker is a local copy in `public/scripts/umami.js`. After a failed load, the next "Yes" tries again.
- Send nothing before "Yes", and do not load the tracker before "Yes". `createAnalytics` is the one gate for all sends.
- Before the answer, the first 20 events and the filtered campaign tags wait in memory. "Yes" sends them, and "No" deletes them.
- The app does not read Do Not Track or Global Privacy Control, because it asks the visitor. Do not add the attribute `data-do-not-track` to the tracker.

### Deployment

- The live site is on Vercel. `vercel.json` has the install command. The production settings for Vercel are in `README.md`.
- The Docker setup (`Dockerfile`, `docker-compose.yml`, `nginx.conf`) runs the app behind nginx.
- The 4 security headers are in `nuxt.config.ts` (`$production.routeRules`). HSTS is in `nginx.conf`.

## Environment Variables

```env
OPENROUTER_API_KEY=your_key
COMPLETION_MODEL=deepseek/deepseek-v4.1-flash-1214  # Needs vision, structured output, and a zero-data-retention provider
UMAMI_WEBSITE_ID=your_id                    # Build-time default of runtimeConfig.public.umamiWebsiteId
# NUXT_PUBLIC_UMAMI_WEBSITE_ID=             # Run-time override; docker-compose maps UMAMI_WEBSITE_ID to it
# NUXT_PUBLIC_UMAMI_DOMAIN=                 # Domain that the tracker counts; default splitbill.wandana.dev
# RATE_LIMIT_PER_MIN=5
# RATE_LIMIT_PER_HOUR=20
# PARSE_MAX_INFLIGHT=3                      # Parses in flight at the same time; integer >= 1
# TRUST_PROXY=true                          # Behind nginx or on Vercel only; key on the rightmost X-Forwarded-For entry
```

## Rules for Code Changes

### Where code goes

- State and actions go into `src/composables/useBill.ts`. UI goes into `src/components/Bill/`. Put pure logic in `src/utils/` and give it a `node:test` file.
- A file with a unit test imports its siblings with the `.ts` extension, and imports from `vue` explicitly. It uses no Nuxt auto-import.
- `src/components/ui/` has no auto-import. Import each component by its path, for example `@/components/ui/button`.
- Pass the result of `buttonVariants()` through `cn()`. `cva` only joins the classes, so two classes can conflict.
- The icons are inline SVG components in `src/components/Icon/`.
- Write UI copy and comments in Simplified Technical English.

### Tests

- A test or a script that opens the app must stub `/api/parse`. The server calls OpenRouter also with a dummy key. No test calls OpenRouter, Umami, or `splitbill.wandana.dev`.
- Browser tests use roles and visible names. The only `data-testid` values are `paper`, `bottom-area`, and `amounts`.
- `playwright.config.ts` stores the answer "no" for each browser test, so the bar does not show. A test about the consent selects another start with `test.use({ storageState: NO_ANSWER })` or `ANSWERED_YES`, from `e2e/consent-state.ts`.
- The bar and each step have a link "Privacy". Start the locator at `main` or at the region of the bar, so that it finds one link.
- `src/deploy-config.test.ts` does string checks on the deploy files. When you change a file that it checks, change the test too.
- `src/server/utils/parse-handler.test.ts` runs the full handler with a stubbed `fetch`.
- Tests read `AGENTS.md` and `README.md`. Both files must contain "Step 1 of 4", "Step 1 of 5", "1,024 px", and the `COMPLETION_MODEL` value of `.env.example`.
- Record each layout capture only through the `e2e/journey.spec.ts` fixture tour. It captures the six views as test attachments and checks horizontal overflow at 740 × 360, 768, 1023, 1024, and the project width.

### Layout and focus

- Keep one mounted editor per field. Do not render a second set of inputs for desktop.
- Reflow without losing focus, drafts, selections, or reading position.
- The main button stays enabled. A tap that cannot continue says what is missing and focuses the relevant field or item.
- Removing a person or a line keeps focus on a usable control.
- On every step change, focus the page heading. On dialog close, return focus to the trigger.
- Preserve the active dish, share editor, and focused control across the 1,024 px breakpoint.

### UI

- Text has a contrast of 4.5:1 or more. Control edges and the focus ring have 3:1 or more.
- Each control is 44 px high or more. The text of an input is 16 px or more.
- Buttons, links, lists, and labels with `for` show the pointer cursor. The rule is in `@layer base` of `src/assets/theme.css`, so do not add `cursor-pointer` to a component. The switch while it is disabled, and a button with `aria-disabled`, show `cursor-not-allowed`. Text fields keep the text cursor.
- Keep visible focus rings and outlines for forced colors, and honor reduced motion.
- Limits: 20 people, 40 characters for a name, a weight of 1 to 99, and a photo of 25 MB.

The five manual checks for UI changes are: keyboard only, real 200% browser zoom, both light and dark themes, forced colors, and reduced motion. Check both themes by the system setting and by the theme control.

### Dependencies

- **No new runtime dependencies.** The permitted exceptions are `reka-ui`, `cn`, `@vueuse/core`, and `class-variance-authority`. The development exceptions are `h3`, `@playwright/test`, `@axe-core/playwright`, and the packages of the build.
- Never add `@lucide/vue`, `shadcn-nuxt`, or `vaul-vue`. Do not add the package `nitro`.
- shadcn-vue: use `npx shadcn-vue@2.9.0 add`, never `@latest`, and read each copied file. The command installs `@lucide/vue`. Remove that package again.
- All versions in `package.json` are exact, and each one is 7 days old or more (`.npmrc`). TypeScript stays below 6.1. A major update of Nuxt needs a new lockfile.
- `h3` is a direct development package, because 6 server files import it.
- Run `npm run deps:check` after each change of the lockfile. Do not keep the change when the check fails.
- `npm audit` reports 10 vulnerabilities (9 moderate, 1 high) from 24 advisories (22 `tar`, 2 `minimatch`). All are in build tools and in `scripts/audit-allowlist.json` until 2027-03-25. Do not use the downgrade that npm proposes.

## Baseline on 2026-12-26

- **Lint:** passes with 0 errors and 0 warnings.
- **Type check:** passes.
- **Build:** passes.
- **Dependency check:** `npm run deps:check` passes.
- **Versions:** Nuxt 4.7.1, Vue 3.5.48, vue-router 5.7.5, Reka UI 2.12.0, zod 4.6.7, Tailwind CSS 4.3.5, TypeScript 6.0.3, vue-tsc 3.4.3, h3 1.15.11, Playwright 1.66.1.
