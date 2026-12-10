import express from "express";
import cors from "cors";
import qr from "qr-image";
import { rateLimit } from "express-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// Requests per IP per window. Tests pass smaller numbers through createApp().
export const DEFAULT_LIMITS = {
  // Everything except /health
  global: { windowMs: FIFTEEN_MINUTES, limit: 300 },
  // Each call renders an image, so it gets the tightest budget
  generate: { windowMs: FIFTEEN_MINUTES, limit: 60 },
  // The frontend pings /health a few times per visit to wake the free instance.
  // Only a high safety cap, so warm-up is never throttled.
  health: { windowMs: 60 * 1000, limit: 120 },
};

// Allowed browser origins: localhost dev, any https *.vercel.app host (anchored),
// plus optional extra origins via ALLOWED_ORIGINS="https://a.com,https://b.com"
const VERCEL_ORIGIN = /^https:\/\/([a-z0-9-]+\.)*[a-z0-9-]+\.vercel\.app$/i;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;

export function parseOrigins(value) {
  return String(value || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

export function isAllowedOrigin(origin, extraOrigins = []) {
  return VERCEL_ORIGIN.test(origin) || LOCAL_ORIGIN.test(origin) || extraOrigins.includes(origin);
}

/**
 * Express "trust proxy" setting from the TRUST_PROXY env var.
 * Render puts its own proxy in front of the service, so the default there is 1 hop
 * (the client IP is the last address that proxy appends to X-Forwarded-For).
 * Accepts a hop count ("1", "3"), "true"/"false", or a comma list of addresses/subnets.
 */
export function parseTrustProxy(value, onRender = false) {
  const raw = String(value ?? "").trim();
  if (!raw) return onRender ? 1 : false;
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === "true") return true;
  if (raw === "false") return false;
  return parseOrigins(raw);
}

// Add https:// when the input has no scheme (e.g. "google.com")
export function normalizeUrl(input) {
  const trimmed = String(input ?? "").trim();
  if (!trimmed) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function isValidUrl(string) {
  try {
    const u = new URL(string);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return u.hostname === "localhost" || u.hostname.includes(".");
  } catch {
    return false;
  }
}

const EC_LEVELS = ["L", "M", "Q", "H"];

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// JSON 429 body. express-rate-limit has already set Retry-After and the
// RateLimit / RateLimit-Policy headers by the time this runs.
function tooManyRequests(req, res, next, options) {
  const retryAfter = Number(res.getHeader("Retry-After")) || Math.ceil(options.windowMs / 1000);
  res.status(options.statusCode).json({
    error: "Too many requests. Please wait a moment and try again.",
    retryAfter,
  });
}

function limiter({ windowMs, limit }, identifier) {
  return rateLimit({
    windowMs,
    limit,
    identifier,
    // IETF draft-8: combined `RateLimit` and `RateLimit-Policy` headers, plus Retry-After on 429
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // CORS preflights are free: they are not the request being limited
    skip: (req) => req.method === "OPTIONS",
    handler: tooManyRequests,
  });
}

/**
 * Build the Express app without listening, so tests can import it.
 * @param {object} [options]
 * @param {string[]} [options.allowedOrigins] extra CORS origins
 * @param {boolean|number|string[]} [options.trustProxy] Express "trust proxy" value
 * @param {object} [options.limits] overrides for DEFAULT_LIMITS
 */
export function createApp({ allowedOrigins = [], trustProxy = false, limits = {} } = {}) {
  const lim = {
    global: { ...DEFAULT_LIMITS.global, ...limits.global },
    generate: { ...DEFAULT_LIMITS.generate, ...limits.generate },
    health: { ...DEFAULT_LIMITS.health, ...limits.health },
  };

  const app = express();
  app.disable("x-powered-by");
  // Without this, req.ip is Render's proxy and every visitor would share one limit
  app.set("trust proxy", trustProxy);

  // CORS runs first so 429s and errors still carry CORS headers the browser can read
  app.use(
    cors({
      origin: (origin, callback) => {
        // Non-browser requests (curl, health checks) send no Origin header
        if (!origin) return callback(null, true);
        // Disallowed origins simply get no CORS headers (browser blocks them)
        callback(null, isAllowedOrigin(origin, allowedOrigins));
      },
      methods: ["GET", "POST", "OPTIONS"],
      allowedHeaders: ["Content-Type"],
      // Let the frontend read how long to wait after a 429
      exposedHeaders: ["Retry-After", "RateLimit", "RateLimit-Policy"],
    })
  );

  app.get("/health", limiter(lim.health, "health"), (req, res) => {
    res.json({ status: "ok", uptime: process.uptime() });
  });

  // Everything below /health shares the global budget
  app.use(limiter(lim.global, "global"));
  app.use(express.json({ limit: "10kb" }));

  app.post("/generate", limiter(lim.generate, "generate"), (req, res) => {
    const body = req.body || {};
    const url = normalizeUrl(body.url);
    const size = clampInt(body.size, 1, 20, 5);
    const margin = clampInt(body.margin, 0, 10, 4);
    const ec_level = String(body.ec_level ?? "M").toUpperCase();

    if (!url) {
      return res.status(400).json({ error: "URL is required" });
    }
    if (url.length > 2048) {
      return res.status(400).json({ error: "URL is too long (max 2048 characters)" });
    }
    if (!isValidUrl(url)) {
      return res.status(400).json({ error: "Invalid URL format" });
    }
    if (!EC_LEVELS.includes(ec_level)) {
      return res.status(400).json({ error: "Error correction level must be one of L, M, Q, H" });
    }

    try {
      const qr_png = qr.image(url, { type: "png", size, margin, ec_level });
      res.setHeader("Content-Type", "image/png");
      qr_png.on("error", (err) => {
        console.error(err);
        if (!res.headersSent) {
          res.status(500).json({ error: "Failed to generate QR code" });
        } else {
          res.destroy();
        }
      });
      qr_png.pipe(res);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Failed to generate QR code" });
    }
  });

  app.use((req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Body-parser errors (bad JSON, oversized body) as JSON instead of an HTML page
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Request body must be valid JSON" });
    }
    if (err.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body is too large" });
    }
    console.error(err);
    res.status(500).json({ error: "Something went wrong" });
  });

  return app;
}
