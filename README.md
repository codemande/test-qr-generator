<div align="center">

# QR Studio

**Branded QR codes, generated entirely in your browser.**

[![CI](https://github.com/codemande/test-qr-generator/actions/workflows/ci.yml/badge.svg)](https://github.com/codemande/test-qr-generator/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[Live demo](https://test-qr-generator.vercel.app/)** · **[Source on GitHub](https://github.com/codemande/test-qr-generator)** · **[Video walkthrough](https://youtu.be/qychZBPx8pI)**

</div>

![QR Studio in light mode: the content form on the left and a live, styled QR preview with export buttons on the right](docs/screenshots/create-desktop-light.png)

| Dark mode | Phone |
| --- | --- |
| ![QR Studio in dark mode](docs/screenshots/create-desktop-dark.png) | ![QR Studio on a phone](docs/screenshots/create-phone.png) |

## Overview

QR Studio lets you choose what a code should do (open a link, join Wi-Fi, save a contact, send an email or SMS, place a call, or show text), style it with your own colors, module shapes and logo, and export a print-ready file. A private scanner reads codes from the camera or an image, and bulk mode turns a CSV into a ZIP of codes.

Everything you see and download is produced client-side, so the content of a code never has to leave the device. A small Express API is included as an optional full-stack demonstration.

## Features

- **Seven content types:** Link, Text, Wi-Fi, Contact (vCard 3.0), Email, SMS and Phone, each with validation and clear error messages.
- **Styling:** six module patterns, corner frame and center shapes, color presets or any hex value, a scan-contrast warning, and a center logo (error correction is locked to High while a logo is in use).
- **Export:** PNG and SVG at 512, 1024 or 2048 px, print-ready PDF (Letter or A4 by locale), copy to clipboard, and the native share sheet where supported.
- **Bulk from CSV:** map content and file-name columns, preview the first code, and download up to 200 codes as a ZIP with an `index.csv` manifest.
- **Scanner:** read codes from the camera or an image, fully in the browser. Links are shown in full and never opened automatically; risky ones (plain `http`, `user@host`, punycode) are flagged. Any scanned code can be loaded back into the generator.
- **Recent history:** the last 12 designs are kept in `localStorage`. Logos and Wi-Fi passwords are never stored.
- **Themes:** light and dark, following the system setting until you choose.
- **Accessibility:** WCAG 2.2 AA checked with axe-core, full keyboard operation, 44 px touch targets on touch screens, live-region status messages, and a still alternative for every animation when reduced motion is on.
- **Optional API demo:** a "Plain black & white PNG via API" button calls the Express backend. The page wakes the free-tier server in the background on load.

| Bulk from CSV | Scan |
| --- | --- |
| ![Bulk mode with pasted CSV rows and column mapping](docs/screenshots/bulk-desktop.png) | ![Scan mode in dark theme](docs/screenshots/scan-desktop-dark.png) |

### Loading mark

Wherever the app waits (first load, the lazily loaded scanner, or the backend waking up) it shows one consistent mark: three finder patterns whose centers lock on in turn while data modules assemble corner to corner. It is pure SVG and CSS, follows the theme, and becomes a still, finished code under reduced motion.

| Light | Dark |
| --- | --- |
| ![Loading mark over the preview while the server wakes up, light theme](docs/screenshots/loader-light.png) | ![Loading mark, dark theme](docs/screenshots/loader-dark.png) |

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript (strict), Vite, qr-code-styling, jsPDF, JSZip, Papa Parse, jsQR (the last four loaded on demand) |
| Backend | Node.js, Express, TypeScript (strict, compiled with `tsc`), express-rate-limit, qr-image |
| Quality | Vitest, Supertest, ESLint with typescript-eslint strict type-checked rules, GitHub Actions |
| Hosting | Vercel (frontend), Render (backend), both on free tiers |

## Architecture

```
project-root/
├── my-app/              React 19 + Vite frontend (Vercel)
│   ├── public/          Favicons, app icons, social preview image, web manifest
│   └── src/
│       ├── App.tsx      Layout and state: content, style, export, views
│       ├── components/  QrPreview, PayloadForm, BulkPanel, ScanView, QrLoader, ...
│       ├── hooks/       useHistory, useBulk, useCameraScanner
│       └── lib/         Pure, unit-tested logic (payloads, bulk, history, scanParse,
│                        exporters, api, warmup); models.ts holds the shared types
├── backend/             Express API (Render)
│   └── src/
│       ├── app.ts       createApp(): CORS, rate limits, GET /health, POST /generate
│       ├── app.test.ts  Vitest + Supertest HTTP tests
│       └── server.ts    Reads env vars and calls listen()
├── .github/workflows/   CI for both packages
└── docs/screenshots/    Images used in this README
```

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

### Design decisions

- **Client-side rendering.** Styled codes, PNG/SVG/PDF exports, bulk ZIPs and scans all happen in the browser. The preview is instant and nothing you type leaves the page.
- **On-demand loading.** The scanner, jsQR (only when native `BarcodeDetector` cannot read QR), jsPDF, JSZip and Papa Parse are separate chunks fetched when first needed. The main bundle is about 99 KB gzipped.
- **Optional backend.** The API turns a link into a plain black-and-white PNG with `qr-image`, demonstrating validation, a JSON error contract, CORS, rate limiting and cold starts. Without `VITE_API_URL` the API button simply does not appear.
- **Free-tier friendly.** On load the frontend pings `GET /health` up to four times with backoff (25 s timeout each), so Render's sleeping instance is usually awake before the button is pressed.
- **Strict, narrow types.** Both packages use `strict` and `noUncheckedIndexedAccess` with no `any`. QR types are a discriminated union (`QrValuesMap`, `QrPayload`), form fields and scan results are unions on `kind`, stored history has a versioned schema validated field by field, and API errors are `ApiError` instances with a `kind` and a visitor-friendly message. Shared models live in [`my-app/src/lib/models.ts`](my-app/src/lib/models.ts).

### API

| Endpoint | Description |
| --- | --- |
| `GET /health` | Liveness check, used by the warm-up ping |
| `POST /generate` | Body `{ url, size, margin, ec_level }`; returns a PNG |

The server checks the origin, charges the caller's rate-limit budget, parses at most 10 KB of JSON, adds `https://` to scheme-less input, validates the URL, clamps numeric options, and streams back a PNG. Every error is JSON (`{ "error": "..." }`) with a matching status code.

## Getting started

**Prerequisite:** Node.js 20.19 or newer.

```bash
# Backend: http://localhost:5001 (restarts on changes to src/)
cd backend
npm install
npm run dev
```

```bash
# Frontend: http://localhost:5173
cd my-app
npm install
npm run dev
```

`my-app/.env.development` points the frontend at the local backend:

```
VITE_API_URL=http://localhost:5001
```

## Scripts

| Command | Frontend (`my-app`) | Backend (`backend`) |
| --- | --- | --- |
| `npm run dev` | Vite dev server | `tsx watch` on `src/server.ts` |
| `npm run typecheck` | `tsc -b` | `tsc --noEmit` |
| `npm run lint` | ESLint + typescript-eslint | ESLint + typescript-eslint |
| `npm test` | Vitest unit tests for `src/lib` | Vitest + Supertest HTTP tests |
| `npm run build` | Type check, then production build to `dist/` | Compile `src/` to `dist/` (tests excluded) |
| `npm run preview` / `npm start` | Serve the production build | `node dist/server.js` |

## Testing and CI

- **Frontend:** logic that can break quietly lives in pure modules under `src/lib` and is unit tested: payload encoding per content type, CSV parsing and bulk limits, history storage and redaction, scan parsing and risk flags, exporters, API error messages (including 429 and `Retry-After`), warm-up backoff and the loader glyph.
- **Backend:** `createApp()` is exported without calling `listen()`, so tests drive the real Express app in memory. They cover the health check, every validation rule, URL normalization, the JSON error contract, the CORS allowlist and look-alike origins, preflights, each rate limit with its 429 body and headers, and per-IP limiting behind a trusted proxy.
- **Accessibility and performance:** checked with axe-core through Playwright (phone, tablet and desktop, light and dark, all views) and with Lighthouse.
- **CI:** [`ci.yml`](.github/workflows/ci.yml) runs `npm ci`, type check, lint, test and build for both packages on every push and pull request, on the current Node.js LTS with npm caching. A newer commit on the same branch cancels the run in progress.

## Deployment

### Backend on Render

1. Create a **Web Service** from this repository with **Root Directory** `backend`.
2. Set the build command to `npm ci --include=dev && npm run build` and the start command to `npm start`. Render provides `PORT`. The build needs the TypeScript compiler, a dev dependency, so `--include=dev` keeps it installed even when `NODE_ENV=production`.
3. Optionally set `ALLOWED_ORIGINS` for extra CORS origins such as a custom domain. Localhost and any `https://*.vercel.app` origin are already allowed, which covers the live site and its preview deployments.
4. Optionally set `TRUST_PROXY` if your proxy setup differs from Render's default (see below).

Free instances sleep after about 15 minutes idle and take 30 to 60 seconds to wake. The frontend's warm-up ping and loading mark cover that delay.

### Frontend on Vercel

1. Import the repository and set **Root Directory** to `my-app`. Vercel detects Vite (build `npm run build`, output `dist`).
2. Optionally set `VITE_API_URL` to your deployed backend URL. Without it the app works fully and only the API button is hidden.
3. Optionally set `VITE_SITE_URL` to your public URL for absolute social-preview tags (`og:image`, `og:url`, canonical link). Otherwise the build uses Vercel's `VERCEL_PROJECT_PRODUCTION_URL`.
4. Redeploy after changing environment variables, since Vite inlines them at build time.

### Environment variables

| Variable | Package | Required | Purpose |
| --- | --- | --- | --- |
| `PORT` | Backend | Set by Render | Port to listen on (5001 locally) |
| `ALLOWED_ORIGINS` | Backend | No | Extra CORS origins, comma-separated |
| `TRUST_PROXY` | Backend | No | Proxy hops or subnets to trust; defaults to `1` on Render, off elsewhere |
| `VITE_API_URL` | Frontend | No | Backend URL; without it the API button is hidden |
| `VITE_SITE_URL` | Frontend | No | Public URL for social preview tags |

Frontend variables are public by nature (Vite inlines them), so they hold only URLs. The backend needs no API keys, database or credentials.

## Security and privacy

- **Anchored CORS allowlist.** Only `http://localhost:*`, `http://127.0.0.1:*`, `https://*.vercel.app` and origins in `ALLOWED_ORIGINS` receive CORS headers. Patterns are anchored at both ends, so look-alikes such as `https://my-app.vercel.app.evil.com` are refused (and tested). Requests use `credentials: "omit"`; the API has no cookies or sessions.
- **Input caps.** JSON bodies are limited to 10 KB; URLs to 2,048 characters with `http`/`https` and a real hostname; size to 1 to 20, margin to 0 to 10, and error correction to `L`, `M`, `Q` or `H`. Malformed or oversized bodies get JSON 400 and 413 responses.
- **Rate limiting** with [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit), per client IP and in memory:

  | Scope | Limit | Rationale |
  | --- | --- | --- |
  | `POST /generate` | 60 per 15 minutes | Each call renders an image; invalid requests count too |
  | Everything except `/health` | 300 per 15 minutes | General backstop |
  | `GET /health` | 120 per minute | Safety cap only, so the warm-up ping is never throttled |

  Blocked requests receive 429, a `Retry-After` header and a JSON body such as `{ "error": "...", "retryAfter": 540 }`, and CORS exposes `Retry-After` so the app can say "Please try again in about 9 minutes." Preflights are not charged. Counters reset when the instance restarts; a shared store such as Redis would be the next step for multiple instances.
- **Correct client IPs behind a proxy.** Render's load balancer sits in front of the service, so the server trusts one hop by default (`RENDER=true`). It reads the address the proxy appended to `X-Forwarded-For` and ignores anything a client wrote earlier, so the limit cannot be dodged by spoofing (also tested). If you override `TRUST_PROXY`, raise the hop count one step at a time: too high a value lets clients choose their own IP.
- **Small attack surface.** `x-powered-by` is off, unknown routes return a JSON 404, and only `GET`, `POST` and `OPTIONS` with a `Content-Type` header are allowed cross-origin.
- **Privacy.** QR codes, logos and scanned images are processed in the browser. The only network calls are the optional API button (which sends the link you entered) and the background `/health` ping. History stays in `localStorage`, excludes logos and Wi-Fi passwords, and can be cleared from the Recent panel.
- **Scanner safety.** Scanned links are displayed in full, never opened automatically, and risky patterns are flagged.

## License

Released under the [MIT License](LICENSE). Built with open-source libraries under MIT and Apache-2.0 licenses: React, TypeScript, Vite, qr-code-styling, jsPDF, JSZip, Papa Parse, jsQR, Express, express-rate-limit and qr-image.
