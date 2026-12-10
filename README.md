# QR Studio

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
│   └── server.js      GET /health, POST /generate (plain PNG via qr-image)
└── docs/screenshots/  Images used in this README
```

- **Rendering happens in the browser.** Styled codes are drawn with [qr-code-styling](https://github.com/kozakdenys/qr-code-styling), so the preview is instant and nothing you type leaves the page.
- **Heavy features load on demand.** The scanner (and jsQR, only when the native `BarcodeDetector` can't read QR), jsPDF, JSZip and Papa Parse are separate chunks fetched the first time they're needed. The main bundle is about 99 KB gzipped.
- **The backend is optional.** It exists to show a full-stack round trip. Without `VITE_API_URL` the API button and status line simply don't appear.
- **Free-tier friendly.** On load the frontend pings `GET /health` up to four times with backoff (25 s timeout each), so Render's sleeping instance is usually awake before anyone presses the button.

## Run it locally

Requires Node.js 20 or newer.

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

Accessibility and performance were checked with free tools: axe-core through Playwright (phone, tablet and desktop, light and dark, Create, Advanced, Bulk and Scan views) and Lighthouse (mobile and desktop, light and dark).

## Deploy on free tiers

### Backend on Render

1. Create a **Web Service** from this repository with **Root Directory** `backend`.
2. Build command `npm install`, start command `npm start`. Render sets `PORT` for you.
3. Optional: set `ALLOWED_ORIGINS` to a comma-separated list of extra origins allowed by CORS, such as a custom domain: `https://qr.example.com,https://www.qr.example.com`. Localhost and any `https://*.vercel.app` origin are already allowed.
4. Free instances sleep after about 15 minutes idle and take 30 to 60 seconds to wake. The frontend's warm-up ping and loading mark cover that delay.

### Frontend on Vercel

1. Import the repository and set **Root Directory** to `my-app`. Vercel detects Vite (build `npm run build`, output `dist`).
2. Add the environment variable `VITE_API_URL` with your Render URL, for example `https://your-service.onrender.com` (no trailing slash needed).
3. Optional: set `VITE_SITE_URL` to your public URL, such as a custom domain. Social preview tags (`og:image`, `og:url`, canonical link) need absolute URLs; without this variable the build uses the production domain Vercel exposes as `VERCEL_PROJECT_PRODUCTION_URL`.
4. Redeploy after changing environment variables: Vite bakes them in at build time.

## Privacy

QR codes, logos and scanned images are processed in your browser. The only network calls are the optional API button (it sends the link you entered) and the background `/health` ping. History lives in your browser's `localStorage` and can be cleared from the Recent panel.

## License

Built with open-source libraries under MIT and Apache-2.0 licenses: React, Vite, qr-code-styling, jsPDF, JSZip, Papa Parse, jsQR, Express and qr-image.
