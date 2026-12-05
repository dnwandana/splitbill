<div align="center">

# SplitBill

**AI-powered bill splitting made simple**

Snap a receipt, let AI extract the items, assign who had what, and get instant fair splits.

</div>

---

## Features

- **AI-Powered Receipt Scanning** - Upload a receipt image and let AI extract items, quantities, and prices automatically using vision models
- **Smart Item Assignment** - Assign items to participants with simple clicks. Support for quantity-based sharing (e.g., 3 people split 1 appetizer)
- **Real-Time Calculations** - Instant breakdown of who owes what, including proportional tax allocation
- **30+ Currency Support** - Automatic locale detection with support for 30+ currencies worldwide
- **Privacy-First Design** - No accounts, no database, no persistent data. Everything stays in your browser
- **Mobile Optimized** - Fully responsive design that works seamlessly on desktop and mobile devices

## How It Works

SplitBill guides you through a simple 5-step workflow:

1. **Upload** - Take a photo or upload an image of your receipt (JPEG, PNG, or WebP up to 10MB)
2. **Participants** - Add the people who were part of the meal
3. **Review** - AI extracts all items, quantities, and prices. Edit if needed
4. **Assign** - Click on items to assign them to each person. Share items by quantity
5. **Results** - See exactly who owes what, with tax distributed proportionally

## Quick Start

### Prerequisites

- Node.js v24 or later
- npm or yarn package manager
- [OpenRouter API key](https://openrouter.ai/) (for AI receipt parsing)

### Environment Setup

1. Install dependencies:

```bash
npm install
```

3. Create a `.env` file in the root directory (or copy the example):

```bash
cp .env.example .env
```

4. Configure your environment variables:

```env
OPENROUTER_API_KEY=your_openrouter_api_key_here
COMPLETION_MODEL=qwen/qwen3-vl-8b-instruct
# Optional. Leave it empty to disable analytics.
UMAMI_WEBSITE_ID=
```

### Environment Variables

| Variable             | Description                                                                        | Required |
| -------------------- | ---------------------------------------------------------------------------------- | -------- |
| `OPENROUTER_API_KEY`  | API key from [OpenRouter](https://openrouter.ai/).                                          | Yes      |
| `COMPLETION_MODEL`    | Vision model that supports structured output. Default: `qwen/qwen3-vl-8b-instruct`          | Yes      |
| `UMAMI_WEBSITE_ID`    | Website ID for Umami analytics (anonymous, cookie-free). The build uses it as the default. Leave empty to disable. | No       |
| `NUXT_PUBLIC_UMAMI_WEBSITE_ID` | Run-time override of `UMAMI_WEBSITE_ID`. An empty value disables Umami. `docker-compose.yml` sets it from `UMAMI_WEBSITE_ID`, so Docker users change nothing. | No       |
| `RATE_LIMIT_PER_MIN`  | Per-IP `/api/parse` requests allowed per minute. Default: `5`.                              | No       |
| `RATE_LIMIT_PER_HOUR` | Per-IP `/api/parse` requests allowed per hour. Default: `20`.                               | No       |
| `PARSE_MAX_INFLIGHT`  | Maximum number of `/api/parse` requests that run at the same time. Other requests get `503` with `Retry-After: 5`. Accepts an integer ≥ 1. Default: `3`. | No       |
| `TRUST_PROXY`         | Set to `true` only behind a trusted reverse proxy. The limiter then uses the **rightmost** `X-Forwarded-For` entry. The shipped nginx overwrites `X-Forwarded-For` with the client address. Do not set `false` behind nginx: all users then share the bucket of the nginx IP. Leave unset for direct exposure. docker-compose sets `true` by default. | No       |

### Run Development Server

Start the development server on `http://localhost:3000`:

```bash
npm run dev
```

## Docker Deployment

SplitBill includes a production-ready Docker setup with nginx reverse proxy.

### Using Docker Compose (Recommended)

1. Ensure the `.env` file is configured with your API keys

2. Build and start the services:

```bash
docker-compose up -d
```

3. The app will be available on `http://localhost` (port 80)

### Docker Build Only

If you prefer to manage the container manually:

```bash
docker build -t splitbill .
docker run -p 3000:3000 \
  -e OPENROUTER_API_KEY=your_key \
  -e COMPLETION_MODEL=qwen/qwen3-vl-8b-instruct \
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

- **Content-Security-Policy.** The 443 server in `nginx.conf` sends a baseline `Content-Security-Policy` and `Referrer-Policy: strict-origin-when-cross-origin`. The policy allows only the site itself, plus `https://cloud.umami.is` (script) and `https://gateway.umami.is` (connect). It keeps `'unsafe-inline'` for scripts and styles, because Nuxt and `@nuxtjs/color-mode` emit inline scripts.
- **Add a third-party host.** Add the host to the matching directive (`script-src`, `style-src`, `font-src`, `img-src`, or `connect-src`) in the `add_header Content-Security-Policy` line of `nginx.conf`. Reload nginx. Then open the browser console and make sure that it shows no CSP errors.
- **Parse limits at the edge.** nginx applies `limit_req` (status 429) to every path that starts with `/api/parse`, and `client_max_body_size 11m`. The app applies its own size check, in-flight cap, and per-IP rate limit.
- **Smoke check.** `scripts/smoke-parse-admission.sh <base-url>` checks the size limit, the rate limit, and the path spellings of `/api/parse`. It sends only empty forms, so it never calls OpenRouter. Run it against the app directly, not through nginx. Start the app with `TRUST_PROXY=true`, and start a new process for each run.
- **Memory.** The app container has `mem_limit: 1g` and `NODE_OPTIONS=--max-old-space-size=512`. Under a 1 GiB limit, the default Node heap is about 256 MB, which is too small for three parses at the same time. If you increase `PARSE_MAX_INFLIGHT`, increase both values.
- **CDN.** The shipped config has no CDN. With a CDN in front of nginx, `$remote_addr` is the CDN edge, so all users share one rate-limit bucket. To fix this, configure the nginx `real_ip` module (`set_real_ip_from` with the CDN address ranges, and `real_ip_header`).
- **Health check.** The port-80 server answers `GET /healthz` with `200 ok` and does not redirect it to HTTPS. The nginx healthcheck in `docker-compose.yml` uses `http://127.0.0.1/healthz`.

## Tech Stack

| Category        | Technology                                              |
| --------------- | ------------------------------------------------------- |
| **Framework**   | [Nuxt 4](https://nuxt.com) - Vue 3 Meta Framework       |
| **Language**    | [TypeScript 5.8](https://www.typescriptlang.org)        |
| **UI Library**  | [@nuxt/ui](https://ui.nuxt.com) + Tailwind CSS          |
| **Validation**  | [Zod](https://zod.dev)                                  |
| **AI Provider** | [OpenRouter API](https://openrouter.ai) (Vision Models) |
| **Analytics**   | [Umami](https://umami.is) (Cookie-free, optional)       |
| **Runtime**     | Node.js v24 (Alpine Linux)                              |
| **Web Server**  | nginx (production)                                      |

## Architecture

### Single-Page Application Pattern

SplitBill is a single-page wizard with no external store:

- `src/pages/index.vue` is a thin page shell. It creates the wizard state once with `createSplitBillState()` and provides it.
- Each step component in `src/components/Step/` gets the state with `useSplitBill()`.
- `src/composables/useSplitBill.ts` holds the wizard state, the actions, and the split logic.
- The pure split math is in `src/utils/split.ts`, with unit tests.

### Background AI Processing

Receipt parsing happens asynchronously via OpenRouter's vision API while users continue through the workflow. The AI extraction doesn't block the user experience.

### Proportional Tax Splitting

Tax is distributed fairly based on each participant's share of the total bill:

```
Participant Tax = (Participant Items Total / Overall Subtotal) × Total Tax
```

This ensures that someone who ordered a $5 appetizer pays less tax than someone who ordered a $50 steak.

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

## Privacy & Security

SplitBill is designed with privacy as a core principle:

- **No Persistent Data** - All data is stored in-memory only. Nothing is saved to databases.
- **No User Accounts** - No sign-up, login, or personal information required.
- **No Tracking Cookies** - Umami analytics is completely cookie-free and anonymous.
- **Receipt Images** - Images are sent to OpenRouter for parsing and not stored afterwards.
- **Fonts** - `@nuxt/fonts` (added by `@nuxt/ui`) self-hosts the web fonts. The page makes no third-party font request. The build still downloads the font files, so `nuxt build` needs network access.
- **Open Source** - Full transparency into how the application works.

## Development

### Available Commands

```bash
npm run dev      # Start development server (http://localhost:3000)
npm run build    # Production build
npm run generate # Static site generation
npm run preview  # Preview production build
```
