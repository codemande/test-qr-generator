import express, { type ErrorRequestHandler, type Express, type Request, type RequestHandler } from "express";
import cors from "cors";
import qr from "qr-image";
import { rateLimit, type Options as RateLimitOptions } from "express-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export interface Limit {
  windowMs: number;
  limit: number;
}

export type LimitName = "global" | "generate" | "health";
export type Limits = Record<LimitName, Limit>;

/** Express "trust proxy" value: hop count, all/none, or a list of addresses/subnets. */
export type TrustProxy = boolean | number | string[];

export interface AppOptions {
  /** Extra CORS origins on top of localhost and *.vercel.app */
  allowedOrigins?: string[];
  trustProxy?: TrustProxy;
  /** Per-limiter overrides for DEFAULT_LIMITS */
  limits?: Partial<Record<LimitName, Partial<Limit>>>;
}

/** Fields the client may send to POST /generate. Everything is unchecked input. */
interface GenerateBody {
  url?: unknown;
  size?: unknown;
  margin?: unknown;
  ec_level?: unknown;
}

const EC_LEVELS = ["L", "M", "Q", "H"] as const;
type EcLevel = (typeof EC_LEVELS)[number];

// Requests per IP per window. Tests pass smaller numbers through createApp().
export const DEFAULT_LIMITS: Readonly<Limits> = {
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

export function parseOrigins(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

export function isAllowedOrigin(origin: string, extraOrigins: readonly string[] = []): boolean {
  return VERCEL_ORIGIN.test(origin) || LOCAL_ORIGIN.test(origin) || extraOrigins.includes(origin);
}

/**
 * Express "trust proxy" setting from the TRUST_PROXY env var.
 * Render puts its own proxy in front of the service, so the default there is 1 hop
 * (the client IP is the last address that proxy appends to X-Forwarded-For).
 * Accepts a hop count ("1", "3"), "true"/"false", or a comma list of addresses/subnets.
 */
export function parseTrustProxy(value: string | undefined, onRender = false): TrustProxy {
  const raw = (value ?? "").trim();
  if (!raw) return onRender ? 1 : false;
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === "true") return true;
  if (raw === "false") return false;
  return parseOrigins(raw);
}

// JSON bodies can hold any type. Coerce like String() does, with null/undefined as "".
function toText(value: unknown): string {
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- objects become "[object Object]" and fail validation
  return String(value ?? "");
}

// Add https:// when the input has no scheme (e.g. "google.com")
export function normalizeUrl(input: unknown): string {
  const trimmed = toText(input).trim();
  if (!trimmed) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function isValidUrl(string: string): boolean {
  try {
    const u = new URL(string);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return u.hostname === "localhost" || u.hostname.includes(".");
  } catch {
    return false;
  }
}

function isEcLevel(value: string): value is EcLevel {
  return (EC_LEVELS as readonly string[]).includes(value);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// JSON 429 body. express-rate-limit has already set Retry-After and the
// RateLimit / RateLimit-Policy headers by the time this runs.
const tooManyRequests: RateLimitOptions["handler"] = (_req, res, _next, options) => {
  const retryAfter = Number(res.getHeader("Retry-After")) || Math.ceil(options.windowMs / 1000);
  res.status(options.statusCode).json({
    error: "Too many requests. Please wait a moment and try again.",
    retryAfter,
  });
};

function limiter({ windowMs, limit }: Limit, identifier: LimitName): RequestHandler {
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

/** Build the Express app without listening, so tests can import it. */
export function createApp({ allowedOrigins = [], trustProxy = false, limits = {} }: AppOptions = {}): Express {
  const lim: Limits = {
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

  app.get("/health", limiter(lim.health, "health"), (_req, res) => {
    res.json({ status: "ok", uptime: process.uptime() });
  });

  // Everything below /health shares the global budget
  app.use(limiter(lim.global, "global"));
  app.use(express.json({ limit: "10kb" }));

  app.post("/generate", limiter(lim.generate, "generate"), (req: Request<object, unknown, GenerateBody | undefined>, res) => {
    const body: GenerateBody = req.body ?? {};
    const url = normalizeUrl(body.url);
    const size = clampInt(body.size, 1, 20, 5);
    const margin = clampInt(body.margin, 0, 10, 4);
    const ec_level = toText(body.ec_level ?? "M").toUpperCase();

    if (!url) {
      return res.status(400).json({ error: "URL is required" });
    }
    if (url.length > 2048) {
      return res.status(400).json({ error: "URL is too long (max 2048 characters)" });
    }
    if (!isValidUrl(url)) {
      return res.status(400).json({ error: "Invalid URL format" });
    }
    if (!isEcLevel(ec_level)) {
      return res.status(400).json({ error: "Error correction level must be one of L, M, Q, H" });
    }

    try {
      const qr_png = qr.image(url, { type: "png", size, margin, ec_level });
      res.setHeader("Content-Type", "image/png");
      qr_png.on("error", (err: Error) => {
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

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Body-parser errors (bad JSON, oversized body) as JSON instead of an HTML page.
  // Express only treats a handler with four parameters as an error handler.
  const onError: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
    const type = typeof err === "object" && err !== null && "type" in err ? err.type : undefined;
    if (type === "entity.parse.failed") {
      res.status(400).json({ error: "Request body must be valid JSON" });
      return;
    }
    if (type === "entity.too.large") {
      res.status(413).json({ error: "Request body is too large" });
      return;
    }
    console.error(err);
    res.status(500).json({ error: "Something went wrong" });
  };
  app.use(onError);

  return app;
}
