# QR Studio

[![CI](https://github.com/codemande/test-qr-generator/actions/workflows/ci.yml/badge.svg)](https://github.com/codemande/test-qr-generator/actions/workflows/ci.yml)

**[Live demo](https://test-qr-generator.vercel.app/)** · [Source on GitHub](https://github.com/codemande/test-qr-generator)

Branded QR codes, made in your browser. Pick what the code should open (a link, Wi-Fi login, contact card, email, SMS, phone number or plain text), style it with your colors, module shapes and logo, then export a print-ready file. A private scanner reads codes from your camera or an image, and bulk mode turns a CSV into a ZIP of codes.

![QR Studio in light mode: the content form on the left and a live, styled QR preview with export buttons on the right](docs/screenshots/create-desktop-light.png)

| Dark mode | Phone |
| --- | --- |
| ![QR Studio in dark mode](docs/screenshots/create-desktop-dark.png) | ![QR Studio on a phone](docs/screenshots/create-phone.png) |

## Features

- **Seven content types**: Link, Text, Wi-Fi, Contact (vCard 3.0), Email, SMS and Phone, each with validation and helpful errors.
- **Styling**: six module patterns, corner frame and center shapes, color presets or any hex color, a scan-contrast warning, and a center logo (error correction is locked to High while a logo is in use).
- **Export**: PNG and SVG at 512, 1024 or 2048 px, a print-ready PDF (Letter or A4, chosen from your locale), copy to clipboard, and the native share sheet where the browser supports it.
- **Recent history**: the last 12 designs are kept in `localStorage`. Logos and Wi-Fi passwords are never stored.
- **Bulk from CSV**: map the content and file name columns, preview the first code, and download up to 200 codes as a ZIP with an `index.csv` manifest.
- **Scan**: read a code from the camera or an image, entirely in the browser. Links are shown in full and never opened automatically; risky ones (plain http, `user@host`, punycode) get a warning. Any scanned code can be loaded back into the generator.
- **API demo**: an optional "Plain black & white PNG via API" button calls the Express backend. The page wakes the free-tier server in the background on load, and shows a centered loading animation while it boots.
- **Light and dark themes**: follows the system setting until you pick one, then remembers your choice.
- **Accessible by design**: WCAG 2.2 AA checked with axe-core, keyboard operable in visual order, 44 px touch targets on touch screens, live-region status messages, and a still version of every animation for people who prefer reduced motion.

### The loading mark

Wherever the app waits (first load, the lazily loaded scanner, or the backend waking up) it shows the same centered mark: three finder patterns whose centers "lock on" in turn while the data modules assemble corner to corner. It is pure SVG and CSS with flat colors, follows the theme, and is replaced by a finished, still code when reduced motion is on.

| Light | Dark |
| --- | --- |
| ![Loading mark over the preview while the server wakes up, light theme](docs/screenshots/loader-light.png) | ![Loading mark, dark theme](docs/screenshots/loader-dark.png) |

| Bulk from CSV | Scan |
| --- | --- |
| ![Bulk mode with pasted CSV rows and column mapping](docs/screenshots/bulk-desktop.png) | ![Scan mode in dark theme](docs/screenshots/scan-desktop-dark.png) |

## Architecture

```
project-root/
├── my-app/            React 19 + Vite frontend (deploys to Vercel)
│   ├── index.html     Meta tags, theme bootstrap, pre-JavaScript boot loader
│   ├── public/        Favicons, app icons, social preview image, robots.txt, web manifest
│   └── src/
│       ├── App.jsx            Layout and state: content, style, export, views
│       ├── loader.css         Loading mark styles (shared with index.html)
│       ├── components/        UI pieces (QrPreview, PayloadForm, BulkPanel, ScanView, QrLoader…)
│       ├── hooks/             useHistory, useBulk, useCameraScanner
│       └── lib/               Pure logic with Vitest tests (payloads, qrTypes, bulk, history,
│                              scanParse, exporters, api, warmup, loaderGlyph)
├── backend/           Express API (deploys to Render)
│   ├── app.js         createApp(): CORS, rate limits, GET /health, POST /generate (plain PNG via qr-image)
│   ├── app.test.js    Vitest + Supertest tests for the HTTP behaviour
│   └── server.js      Reads env vars and calls listen()
├── .github/workflows/ CI: lint, test and build both packages on every push and PR
└── docs/screenshots/  Images used in this README
```

- **Rendering happens in the browser.** Styled codes are drawn with [qr-code-styling](https://github.com/kozakdenys/qr-code-styling), so the preview is instant and nothing you type leaves the page.
- **Heavy features load on demand.** The scanner (and jsQR, only when the native `BarcodeDetector` can't read QR), jsPDF, JSZip and Papa Parse are separate chunks fetched the first time they're needed. The main bundle is about 99 KB gzipped.
- **The backend is optional.** It exists to show a full-stack round trip. Without `VITE_API_URL` the API button and status line simply don't appear.
- **Free-tier friendly.** On load the frontend pings `GET /health` up to four times with backoff (25 s timeout each), so Render's sleeping instance is usually awake before anyone presses the button.

### How the pieces fit

```mermaid
flowchart LR
  subgraph Browser["Visitor's browser"]
    UI["React UI<br/>(forms, styling, export)"]
    LIB["qr-code-styling<br/>renders the styled code"]
    SCAN["Scanner<br/>BarcodeDetector / jsQR"]
    LS[("localStorage<br/>recent designs")]
    UI --> LIB
    UI --> SCAN
    UI <--> LS
  end

  subgraph Vercel["Vercel (static hosting)"]
    STATIC["index.html + JS chunks"]
  end

  subgraph Render["Render (free web service)"]
    CORS["CORS check"] --> RL["Rate limits<br/>per client IP"]
    RL --> H["GET /health"]
    RL --> G["POST /generate<br/>validate, normalize, qr-image"]
  end

  STATIC -- "first load" --> UI
  UI -- "warm-up ping" --> CORS
  UI -- "optional plain PNG" --> CORS
```

**Client-side generation vs the backend.** Everything a visitor sees and downloads (the styled preview, PNG, SVG and PDF exports, bulk ZIPs and scans) is produced in the browser. That keeps it instant and means the content of a code never has to leave the device. The backend does one narrow job: turn a link into a plain black-and-white PNG with `qr-image`. It is there to demonstrate a real API round trip (validation, error contract, CORS, rate limiting, cold starts), and the app works fully without it.

**Request flow for the API button.** The frontend posts `{ url, size, margin, ec_level }` to `/generate`. The server checks the origin, charges the caller's rate-limit budget, parses at most 10 KB of JSON, adds `https://` to scheme-less input, validates it, clamps numeric options to safe ranges, and streams back a PNG. Every error is JSON (`{ "error": "..." }`) with a matching status code, and the frontend shows that message as-is, or a plain-language one for network failures, timeouts and 429s.

### Security decisions

- **Anchored CORS allowlist.** Only `http://localhost:*`, `http://127.0.0.1:*`, `https://*.vercel.app` and origins listed in `ALLOWED_ORIGINS` get CORS headers. The patterns are anchored at both ends, so look-alikes such as `https://my-app.vercel.app.evil.com` or `http://my-app.vercel.app` are refused (and tested). Requests are sent with `credentials: "omit"`; the API has no cookies or sessions to steal.
- **Input caps.** JSON bodies are limited to 10 KB, URLs to 2,048 characters and to `http`/`https` with a real hostname, size to 1 to 20, margin to 0 to 10, and error correction to `L`, `M`, `Q` or `H`. Malformed or oversized bodies get JSON 400 and 413 responses instead of an HTML error page.
- **Rate limiting** with [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit), counted per client IP in memory:

  | Scope | Limit | Why |
  | --- | --- | --- |
  | `POST /generate` | 60 requests per 15 minutes | Each call renders an image; invalid requests count too, so validation can't be probed for free |
  | Everything except `/health` | 300 requests per 15 minutes | A general backstop |
  | `GET /health` | 120 requests per minute | Only a high safety cap, so the warm-up ping is never throttled |

  Responses carry the IETF `RateLimit` and `RateLimit-Policy` headers. A blocked request gets status 429, a `Retry-After` header and a JSON body (`{ "error": "...", "retryAfter": 540 }`). CORS runs before the limiter and exposes `Retry-After`, so the browser can read it and the app says, for example, "Please try again in about 9 minutes." CORS preflights are not charged.
- **Correct client IPs behind Render's proxy.** Render's load balancer sits in front of the service, so Express must trust it (`trust proxy`) or every visitor would share one IP and one budget. The server trusts 1 hop by default when it detects Render (`RENDER=true`), which means it reads the address Render's proxy appended to `X-Forwarded-For` and ignores anything a client wrote earlier in that header, so the limit can't be dodged by spoofing it (also tested). Override with `TRUST_PROXY` if your setup differs (see below).
- **No secrets stored.** The backend needs no API keys, database or credentials. Frontend env vars are public by nature (Vite inlines them), so they hold only URLs.
- **History privacy.** Recent designs live only in the visitor's `localStorage`. Logos (which can be large or sensitive) and Wi-Fi passwords are never written there, and the Recent panel can clear everything.
- **Scanner safety.** Scanned links are shown in full and never opened automatically, and risky ones (plain `http`, `user@host`, punycode) are flagged.
- **Small attack surface.** `x-powered-by` is off, unknown routes return a JSON 404, and only `GET`, `POST` and `OPTIONS` with a `Content-Type` header are allowed cross-origin.

### Testing strategy

- **Frontend (Vitest).** The logic that can break quietly lives in pure modules under `src/lib` and is unit tested: payload encoding for each content type, CSV parsing and bulk limits, history storage and redaction, scan parsing and risk flags, exporters, the API client's error messages (including 429 and `Retry-After`), the warm-up backoff and the loader glyph.
- **Backend (Vitest + Supertest).** `app.js` exports `createApp()` without calling `listen()`, so tests drive the real Express app in memory. They cover the health check, every validation rule, URL normalization, the JSON error contract, the CORS allowlist and look-alike origins, preflights, each rate limit and its 429 body and headers, and per-IP limiting behind a trusted proxy. Tests pass tiny limits through `createApp({ limits })` so they run in milliseconds.
- **Accessibility and performance** were checked by hand with axe-core and Lighthouse (see [Tests and checks](#tests-and-checks)).
- **CI.** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs `npm ci`, lint, tests and build for both packages on every push and pull request, on the current Node.js LTS with the npm cache, and cancels a run when a newer commit arrives on the same branch.

## Run it locally

Requires Node.js 20.19 or newer (CI uses the current LTS).

```bash
# Backend (http://localhost:5001)
cd backend
npm install
npm run dev
```

```bash
# Frontend (http://localhost:5173)
cd my-app
npm install
npm run dev
```

`my-app/.env.development` points the frontend at the local backend:

```
VITE_API_URL=http://localhost:5001
```

## Tests and checks

```bash
cd my-app
npm test          # Vitest unit tests for the pure logic in src/lib
npm run lint      # ESLint
npm run build     # Production build into dist/
npm run preview   # Serve the production build locally
```

```bash
cd backend
npm test          # Vitest + Supertest tests for the HTTP API
npm run lint      # ESLint
npm run build     # Syntax check (the backend has no build step)
```

The same commands run in GitHub Actions on every push and pull request. The badge at the top of this page shows the latest result for [codemande/test-qr-generator](https://github.com/codemande/test-qr-generator/actions/workflows/ci.yml).

Accessibility and performance were checked with free tools: axe-core through Playwright (phone, tablet and desktop, light and dark, Create, Advanced, Bulk and Scan views) and Lighthouse (mobile and desktop, light and dark).

## Deploy on free tiers

### Backend on Render

1. Create a **Web Service** from this repository with **Root Directory** `backend`.
2. Build command `npm ci`, start command `npm start`. Render sets `PORT` for you.
3. Optional: set `ALLOWED_ORIGINS` to a comma-separated list of extra origins allowed by CORS, such as a custom domain. Localhost and any `https://*.vercel.app` origin are already allowed, which covers the live site `https://test-qr-generator.vercel.app` and its preview deployments, so no setting is needed for it.
4. Optional: `TRUST_PROXY` controls how Express finds the visitor's IP for rate limiting. On Render it defaults to `1` (one proxy hop). Set a hop count such as `2` or `3`, `false`, or a comma-separated list of trusted proxy addresses or subnets if your setup differs. To check it, compare the `RateLimit` header's remaining count from two different networks (for example Wi-Fi and phone data): if one network's requests use up the other's budget, the hop count is too low. Raise it one step at a time; too high a value would let clients choose their own IP.
5. Free instances sleep after about 15 minutes idle and take 30 to 60 seconds to wake. The frontend's warm-up ping and loading mark cover that delay. Rate-limit counters live in memory, so they reset when the instance restarts or sleeps; that is fine for one free instance, and a shared store such as Redis would be the next step for several instances.

| Backend variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | Set by Render | Port to listen on (5001 locally) |
| `ALLOWED_ORIGINS` | No | Extra CORS origins, comma-separated |
| `TRUST_PROXY` | No | Proxy hops or subnets to trust; defaults to `1` on Render, off elsewhere |

| Frontend variable | Required | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | No | Backend URL; without it the API button is hidden |
| `VITE_SITE_URL` | No | Public URL for social preview tags |

### Frontend on Vercel

1. Import the repository and set **Root Directory** to `my-app`. Vercel detects Vite (build `npm run build`, output `dist`).
2. Optional: set `VITE_API_URL` to your deployed backend's URL (no trailing slash needed). Without it the app still works fully; only the API button is hidden.
3. Optional: set `VITE_SITE_URL` to your public URL, such as a custom domain. Social preview tags (`og:image`, `og:url`, canonical link) need absolute URLs; without this variable the build uses the production domain Vercel exposes as `VERCEL_PROJECT_PRODUCTION_URL`.
4. Redeploy after changing environment variables: Vite bakes them in at build time.

## Privacy

QR codes, logos and scanned images are processed in your browser. The only network calls are the optional API button (it sends the link you entered) and the background `/health` ping. History lives in your browser's `localStorage` and can be cleared from the Recent panel.

## License

QR Studio is released under the [MIT License](LICENSE).

It is built with open-source libraries under MIT and Apache-2.0 licenses: React, Vite, qr-code-styling, jsPDF, JSZip, Papa Parse, jsQR, Express, express-rate-limit and qr-image.
