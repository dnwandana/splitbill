<div align="center">

# SplitBill

**AI-powered bill splitting made simple**

Snap a receipt, let AI extract the items, assign who had what, and get instant fair splits.

</div>

---

## Features

- **Photo or manual entry.** Take a photo, choose a file, or type the items by hand. An AI model reads the items from the photo. If the parse fails, try again, use another photo, or enter the items by hand.
- **Receipt layout at every size.** Each screen follows a café receipt look. Below 1,024 px the pages stack in one column for phones and tablets. From 1,024 px most layouts put related information side by side, up to 1,180 px wide. The People page stays in one centered column.
- **Names on each item.** Tap the names of the people who had the item. Tap "Everyone" to share it with all of them. From five people, names use two soft columns, and closed items summarize who shared them.
- **"Not equal" shares.** Give one person more shares of an item than another person.
- **Tax and service by share.** Each person pays tax and service in proportion to their items.
- **Share as text.** Share or copy the result for everyone, or for one person. The app uses the native share sheet when it is available, then the clipboard, then selected text. The app asks before a new bill clears an unshared one.
- **Currencies.** SplitBill finds your currency from the browser locale. Each currency has its own decimals.
- **Light and dark.** The colors follow the system setting until you select "Light theme" or "Dark theme" on the start page or on `/privacy`. The browser keeps this choice. SplitBill supports forced colors and reduced motion.
- **Privacy.** No account and no database. The bill is only in the open browser tab. The photo goes to OpenRouter, and an AI model reads it. The names never leave the browser, except when you share the result.

## How It Works

SplitBill has two paths after the start page. The photo path counts 5 steps (Step 1 of 5 at Photo). The manual path counts 4 steps (Step 1 of 4 at People). The start page shows no step count.

Photo path:

1. **Photo.** Take or choose a JPEG, PNG, or WebP photo of up to 25 MB. The browser makes the photo smaller and removes the location data. Read the OpenRouter notice and the Privacy link, then choose "Use this photo". You can enlarge the photo before you continue.
2. **People.** Add the names of the people, up to 20. The app reads the receipt while you type. You can stop the parse, or use the manual fallback if the parse fails.
3. **Review.** Check the items, the tax, and the total. Change a line if it is wrong. On desktop the photo stays beside the items; on phones a thumbnail opens the enlarged photo without losing your draft.
4. **Assign.** Tap the names on each item. From five people on a phone, one item is open at a time.
5. **Results.** See a receipt for each person, or a compact list from five people, and share it.

Manual path: start with "Enter the items by hand", then add names (People), enter items (Review), assign them (Assign), and see the split (Results).

## Quick Start

### Prerequisites

- Node.js `^24.15.0`
- npm 11.17 or later. Use npm only, because the protection rules in `.npmrc` are npm rules.
- [OpenRouter API key](https://openrouter.ai/) (for AI receipt parsing)

### Environment Setup

1. Install dependencies:

```bash
npm install
```

2. Create a `.env` file in the root directory (or copy the example):

```bash
cp .env.example .env
```

3. Configure your environment variables:

```env
OPENROUTER_API_KEY=your_openrouter_api_key_here
COMPLETION_MODEL=deepseek/deepseek-v4.1-flash-1214
# Optional. Leave it empty to disable analytics.
UMAMI_WEBSITE_ID=
```

### Environment Variables

| Variable             | Description                                                                        | Required |
| -------------------- | ---------------------------------------------------------------------------------- | -------- |
| `OPENROUTER_API_KEY`  | API key from [OpenRouter](https://openrouter.ai/).                                          | Yes      |
| `COMPLETION_MODEL`    | Model with vision and structured output, from a provider with zero data retention. If no such provider exists for the model, each parse fails with `502`. Example: `deepseek/deepseek-v4.1-flash-1214` | Yes      |
| `UMAMI_WEBSITE_ID`    | Website ID for Umami analytics (cookie-free). The build uses it as the default. Leave empty to disable. | No       |
| `NUXT_PUBLIC_UMAMI_WEBSITE_ID` | Run-time override of `UMAMI_WEBSITE_ID`. An empty value disables Umami. `docker-compose.yml` sets it from `UMAMI_WEBSITE_ID`, so Docker users change nothing. | No       |
| `NUXT_PUBLIC_UMAMI_DOMAIN` | The domain that the tracker counts. Default: `splitbill.wandana.dev`. Set it to your own domain when you host the app yourself. | No       |
| `RATE_LIMIT_PER_MIN`  | Per-IP `/api/parse` requests allowed per minute. Default: `5`.                              | No       |
| `RATE_LIMIT_PER_HOUR` | Per-IP `/api/parse` requests allowed per hour. Default: `20`.                               | No       |
| `PARSE_MAX_INFLIGHT`  | Maximum number of `/api/parse` requests that run at the same time. Other requests get `503` with `Retry-After: 5`. Accepts an integer ≥ 1. Default: `3`. | No       |
| `TRUST_PROXY`         | Set to `true` only behind a trusted reverse proxy, such as nginx or Vercel. The limiter then uses the **rightmost** `X-Forwarded-For` entry. The shipped nginx overwrites `X-Forwarded-For` with the client address. Do not set `false` behind nginx: all users then share the bucket of the nginx IP. Leave unset for direct exposure. docker-compose sets `true` by default. | No       |

### Run Development Server

Start the development server on `http://localhost:3000`:

```bash
npm run dev
```

## Docker Deployment

SplitBill includes a production-ready Docker setup with nginx reverse proxy.

### Using Docker Compose (Recommended)

1. Make sure that the `.env` file has your API keys.

2. Put the TLS certificate files in `./ssl/`. nginx does not start without them. See [SSL/HTTPS Setup](#sslhttps-setup).

3. Build and start the services:

```bash
docker-compose up -d
```

4. Open `https://localhost`. nginx redirects port 80 to HTTPS.

The images in `Dockerfile` and the compose files have a fixed version and a digest.

`docker-compose.local.yml` runs the development server. It runs `npm ci` at each start, because the volume `node_modules` keeps old packages. To start with an empty volume, run this command:

```bash
docker compose -f docker-compose.local.yml down -v
```

### Docker Build Only

If you prefer to manage the container manually:

```bash
docker build -t splitbill .
docker run -p 3000:3000 \
  -e OPENROUTER_API_KEY=your_key \
  -e COMPLETION_MODEL=deepseek/deepseek-v4.1-flash-1214 \
  --name splitbill \
  splitbill
```

### SSL/HTTPS Setup

For production deployments with HTTPS:

1. Place your SSL certificates in `./ssl/` directory:
   - `ssl/fullchain.pem` - Your certificate chain
   - `ssl/privkey.pem` - Your private key

2. Ensure `nginx.conf` is configured for SSL (port 443)

3. Start with docker-compose as above

### Security Headers, Limits, and Memory

- **Security headers.** `nuxt.config.ts` (`$production.routeRules`) sends `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, and `Referrer-Policy` on each host. The policy allows the site itself, and `connect-src` also permits `https://gateway.umami.is`. It keeps `'unsafe-inline'` for scripts and styles, because Nuxt emits inline code. The theme script in the head is also inline. A later change to hashes or nonces must include this script. If not, the saved theme stops in production only. The development server does not send these headers. nginx sends `Strict-Transport-Security` only.
- **Add a third-party host.** Change the directive in `nuxt.config.ts` and the test in `src/deploy-config.test.ts`. Build the app again. Then make sure that the browser console shows no CSP errors.
- **Time limits of a parse.** The server stops an OpenRouter call after 30 s and replies with `504`. The browser stops a parse after 60 s.
- **Parse limits at the edge.** nginx applies `limit_req` (status 429) to every path that starts with `/api/parse`, and `client_max_body_size 11m`. The app applies its own size check, in-flight cap, and per-IP rate limit.
- **Smoke check.** `scripts/smoke-parse-admission.sh <base-url>` checks the size limit, the rate limit, and the path spellings of `/api/parse`. It sends only empty forms, so it never calls OpenRouter. Run it against the app directly, not through nginx. Start the app with `TRUST_PROXY=true`, and start a new process for each run.
- **Memory.** The app container has `mem_limit: 1g` and `NODE_OPTIONS=--max-old-space-size=512`. Under a 1 GiB limit, the default Node heap is about 256 MB, which is too small for three parses at the same time. If you increase `PARSE_MAX_INFLIGHT`, increase both values.
- **CDN.** The shipped config has no CDN. With a CDN in front of nginx, `$remote_addr` is the CDN edge, so all users share one rate-limit bucket. To fix this, configure the nginx `real_ip` module (`set_real_ip_from` with the CDN address ranges, and `real_ip_header`).
- **Health check.** The port-80 server answers `GET /healthz` with `200 ok` and does not redirect it to HTTPS. The nginx healthcheck in `docker-compose.yml` uses `http://127.0.0.1/healthz`.

## Deploy on Vercel

`vercel.json` sets the install command. These settings are a condition for production:

1. Set `TRUST_PROXY=true`. Without it, all visitors can share one rate limit.
2. Add one rate limit rule in the Vercel Firewall: "Request Path", "Starts with", `/api/parse`. Test `/api/parse/` and `/%61pi/parse` on the preview with empty forms. The limit in the app counts for one instance only.
3. Set a spending limit on the OpenRouter key. Check the deployed `COMPLETION_MODEL` in the [OpenRouter model catalog](https://openrouter.ai/models). Confirm that an endpoint available to your account supports image input and `structured_outputs` under the [provider routing rules](https://openrouter.ai/docs/guides/routing/provider-selection). Disable Safety Retention in the account settings if enabled. Use a synthetic receipt for the preview check.
4. Set `NUXT_PUBLIC_UMAMI_WEBSITE_ID` to an id that only this site uses.
5. Check a preview before production:
   - Request `/`, `/privacy`, one file of `/_nuxt/`, one font, and `POST /api/parse` with an empty form.
   - Each reply must have its normal status, its cache header, and the 4 security headers.
   - The JSON error of `/api/parse` has other header values, and this is correct.
   - If the files do not have the headers, add them in `vercel.json`.
6. Photograph the synthetic receipt and submit the photo on the preview. Check that the items, prices and total match.
7. Check one real iPhone and one real Android phone:
   - the camera
   - the photo rotation
   - the share sheet
   - the phone keyboard with the bottom area
   - the consent bar with the bottom area, before an answer
   - a screen reader

**Rollback:** promote the last deployment in Vercel. There is no stored data on the server to change. An old version ignores the values `splitbill.theme` and `splitbill.consent` that stay in the browser. It uses `umami.disabled`, so it does not count a visitor who selected "No". It does not ask, so it counts a visitor who gave no answer, unless the browser sends Do Not Track or Global Privacy Control.

Vercel accepts a request body of 4.5 MB. The smaller photo from the browser stays below this limit.

## Dependency checks

```bash
npm run deps:check
```

The command checks these items:

- The lockfile: each package comes from the npm registry and has a hash.
- The OSV malware reports. The output says "no reported malware", because no tool can prove more.
- The registry signatures.
- `npm audit` against `scripts/audit-allowlist.json`. Each entry of the allow list has a reason and an end date.

A result of "could not check" is a failure.

The command does not check these items:

- the signatures of optional packages for other systems
- the packages that `npx shadcn-vue` downloads
- the Playwright browser

## Tech Stack

| Category        | Technology                                                                   |
| --------------- | ---------------------------------------------------------------------------- |
| **Framework**   | [Nuxt 4](https://nuxt.com) is a Vue 3 meta-framework.                            |
| **Language**    | [TypeScript 6.0](https://www.typescriptlang.org)                             |
| **UI**          | [shadcn-vue](https://www.shadcn-vue.com) on [Reka UI](https://reka-ui.com), Tailwind CSS 4 |
| **Validation**  | [Zod](https://zod.dev)                                                       |
| **AI Provider** | [OpenRouter API](https://openrouter.ai) (vision models)                      |
| **Analytics**   | [Umami](https://umami.is) (cookie-free, optional, local copy of the tracker) |
| **Tests**       | `node:test`, [Playwright](https://playwright.dev) with axe                   |
| **Runtime**     | Node.js 24 (Alpine Linux)                                                    |
| **Web Server**  | nginx (Docker), or Vercel                                                    |

## Architecture

### Single-page wizard

SplitBill has no external store:

- `src/app.vue` creates the bill state once with `createBillState()` from `src/composables/useBill.ts`. Components read it with `useBill()`.
- The URL query `?step=` holds the step. A step opens only when the bill has the data that the step needs.
- The step pages are in `src/components/Bill/`.
- The pure rules are in `src/utils/`, with unit tests.

### Background AI Processing

The app reads the receipt while you add the names. You can stop and enter the items by hand. If the parse fails, you can try again, use another photo, or enter the items by hand.

### Tax and service split

Each person pays tax and service in proportion to their items:

```
Person tax and service = (Person items total / Subtotal) × Tax and service
```

The app calculates in whole minor units of the currency. Thus the lines and the totals add up to the total of the bill.

### Directory Structure

```
src/
├── app.vue                          # Creates the bill state and provides it
├── error.vue                        # Error page
├── pages/
│   ├── index.vue                    # Shows the page of the current step
│   └── privacy.vue                  # Privacy page with the switch and the theme control
├── components/
│   ├── Bill/                        # One page for each step, and the parts of the pages
│   ├── Person/Amounts.vue           # Live amount of each person on Assign
│   ├── Receipt/Paper.vue            # The paper receipt
│   ├── StepShell.vue                # Frame of a step: Back, step number, title, bottom area
│   ├── ConfirmDialog.vue            # Yes or no question
│   ├── ConsentBar.vue               # Asks before the app counts the visit
│   ├── CountSwitch.vue              # "Count my visits" switch
│   ├── ThemeSelect.vue              # "Color theme" select
│   ├── Icon/                        # Inline SVG icons
│   └── ui/                          # shadcn-vue components
├── composables/
│   ├── useBill.ts                   # Bill state and actions
│   ├── useStep.ts                   # The step in the URL, and the leave warning
│   ├── receiptParse.ts              # Parse that can stop, try again, and time out
│   ├── useTheme.ts                  # Color theme of the visit, and its storage
│   ├── useTyping.ts                 # True while a text field of a step has the focus
│   └── useVisitStats.ts             # The answer about the statistics, for the bar and the switch
├── plugins/
│   ├── analytics.client.ts          # Loads the Umami tracker after "Yes"
│   └── theme.client.ts              # Follows a theme change in another tab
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
    ├── theme.ts                     # Theme rules, and the script in the head
    ├── analytics.ts                 # One rule for all sends, and the event queue
    ├── analytics-events.ts          # Typed events and ranges
    └── umami-filter.ts              # Keeps only safe campaign tags
public/
├── favicon.svg
├── favicon.ico
├── robots.txt
└── scripts/umami.js                 # Local copy of the Umami tracker
e2e/                                 # Playwright tests
scripts/                             # Dependency check and smoke check
```

## Privacy & Security

- **The bill.** The bill is only in the memory of the open browser tab. There is no database and no account. A reload or a close of the tab removes the bill.
- **The photo.** The browser makes the photo smaller and removes the location data. The photo then goes through the SplitBill server to OpenRouter, and to the company that runs the AI model. The server sends `zdr: true` and `data_collection: 'deny'`, to request zero data retention. The deployment account must also exclude Safety Retention endpoints. SplitBill does not store the photo.
- **The names.** The names never leave the browser, except when you share the result. The items and the amounts come from the photo, so the AI model sees them.
- **Statistics.** SplitBill asks first. Umami counts a visit only after the visitor selects "Yes", without cookies. "Yes" also sends the data of this visit from before the answer. Umami gets no names, items, amounts, or file names. The switch on `/privacy` changes the answer. When the browser blocks the storage, there is no switch, and Umami gets nothing. The app does not read Do Not Track or Global Privacy Control, because it asks.
- **Stored values.** The stored values are in `localStorage`: `splitbill.consent`, only for "Yes", `umami.disabled`, only for "No", and `splitbill.theme`, only for Light or Dark. If the browser holds both answers, `umami.disabled` has priority.
- **Fonts.** `@nuxt/fonts` serves the web fonts from the site itself. The page makes no third-party font request. The build downloads the font files, so `npm run build` needs network access.

The page `/privacy` gives the full list of the data that Umami gets.

## Development

### Available Commands

```bash
npm run dev        # Start the development server (http://localhost:3000)
npm run build      # Production build
npm run generate   # Static site generation (no /api/parse)
npm run preview    # Preview the production build
npm run typecheck  # Type check
npx eslint .       # Lint
npm test           # Unit tests
npm run test:e2e   # Browser tests (build the app first, then run Playwright)
npm run deps:check # Dependency checks (needs network)
```

Install Chromium before running the browser tests for the first time.

```bash
npx playwright install chromium
```

### Browser tests and fixture tour

The browser tests run in two projects: `phone` at 360 × 740 and `desktop` at 1280 × 800. They stub `/api/parse`, Umami, and every host except the app, so no test calls OpenRouter or a production service. Each test starts with the stored answer "No", except the tests about the consent.

The fixture tour captures all six views (landing, photo, people, review, assign, results) as test attachments in both projects. It checks that no page scrolls sideways at 740 × 360, 768 px, 1023 px, 1024 px, and the project width below and above the 1,024 px breakpoint. It also checks that both guides describe the two step counts and the breakpoint.

```bash
npm run test:e2e -- e2e/journey.spec.ts
```

Use the captured attachments in `test-results/` to compare the layouts. The manual checks for UI changes are keyboard only play, real 200% browser zoom, both light and dark themes, forced colors, and reduced motion. Check both themes by the system setting and by the theme control. Also check phone keyboard clearance and scroll restoration.
