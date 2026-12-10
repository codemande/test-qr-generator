import express from "express";
import cors from "cors";
import qr from "qr-image";

const app = express();
app.use(express.json({ limit: "10kb" }));

// Allowed browser origins: localhost dev, any https *.vercel.app host (anchored),
// plus optional extra origins via ALLOWED_ORIGINS="https://a.com,https://b.com"
const VERCEL_ORIGIN = /^https:\/\/([a-z0-9-]+\.)*[a-z0-9-]+\.vercel\.app$/i;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

function isAllowedOrigin(origin) {
  return (
    VERCEL_ORIGIN.test(origin) ||
    LOCAL_ORIGIN.test(origin) ||
    EXTRA_ORIGINS.includes(origin)
  );
}

app.use(
  cors({
    origin: (origin, callback) => {
      // Non-browser requests (curl, health checks) send no Origin header
      if (!origin) return callback(null, true);
      // Disallowed origins simply get no CORS headers (browser blocks them)
      callback(null, isAllowedOrigin(origin));
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
  })
);

app.get("/health", (req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
});

// Add https:// when the input has no scheme (e.g. "google.com")
function normalizeUrl(input) {
  const trimmed = String(input ?? "").trim();
  if (!trimmed) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function isValidUrl(string) {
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

app.post("/generate", (req, res) => {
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
    return res
      .status(400)
      .json({ error: "Error correction level must be one of L, M, Q, H" });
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

const PORT = process.env.PORT || 5001;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
