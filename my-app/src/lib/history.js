// Recent codes, kept only in this browser's localStorage.
//
// Every function takes the storage object as a parameter so it can be tested
// without a browser, and none of them ever throws: private browsing, blocked
// storage, a full quota or a hand-edited (corrupt) value all degrade to an
// empty or in-memory history.
//
// Privacy rules:
// - Logo images are never stored, only the fact that a logo was used.
// - Wi-Fi passwords are never stored. The entry remembers that one was left out.

import { QR_TYPE_MAP } from "./qrTypes.js";
import { HEX_COLOR } from "./color.js";
import { CORNER_CENTER_STYLES, CORNER_FRAME_STYLES, DEFAULT_STYLE, DOT_STYLES, EC_LEVELS } from "./qr.js";

export const STORAGE_KEY = "qr-studio:history";
export const SCHEMA_VERSION = 1;
export const MAX_ENTRIES = 12;
// Long enough for any real text payload, short enough that 12 entries stay small
const MAX_FIELD_LENGTH = 4000;

// Fields that must never reach storage, by QR type
const SECRET_FIELDS = { wifi: ["password"] };

// ---------------------------------------------------------------------------
// Storage access
// ---------------------------------------------------------------------------

// The browser's localStorage, or null when it is missing or blocked
export function getBrowserStorage() {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const probe = `${STORAGE_KEY}:probe`;
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

function isQuotaError(err) {
  return (
    err?.name === "QuotaExceededError" ||
    err?.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    err?.code === 22 ||
    err?.code === 1014
  );
}

// ---------------------------------------------------------------------------
// Sanitizing: applied when saving and again when loading, so tampered or
// outdated data can never put unexpected values into the editor
// ---------------------------------------------------------------------------

const allowed = (list) => new Set(list.map((o) => o.value));
const STYLE_RULES = {
  dotType: allowed(DOT_STYLES),
  cornerFrameType: allowed(CORNER_FRAME_STYLES),
  cornerCenterType: allowed(CORNER_CENTER_STYLES),
  ecLevel: allowed(EC_LEVELS),
};

const inRange = (value, min, max) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

// The style without the logo image, every value checked against the editor's options
export function sanitizeStyle(style) {
  const s = style && typeof style === "object" ? style : {};
  const out = {};
  for (const [key, set] of Object.entries(STYLE_RULES)) {
    out[key] = set.has(s[key]) ? s[key] : DEFAULT_STYLE[key];
  }
  out.fg = HEX_COLOR.test(s.fg) ? s.fg.toLowerCase() : DEFAULT_STYLE.fg;
  out.bg = HEX_COLOR.test(s.bg) ? s.bg.toLowerCase() : DEFAULT_STYLE.bg;
  out.margin = inRange(s.margin, 0, 40) ? s.margin : DEFAULT_STYLE.margin;
  out.logoSize = inRange(s.logoSize, 0.15, 0.4) ? s.logoSize : DEFAULT_STYLE.logoSize;
  out.logoClearBackground =
    typeof s.logoClearBackground === "boolean" ? s.logoClearBackground : DEFAULT_STYLE.logoClearBackground;
  return out;
}

// Only the fields the type knows, with the type's own value types, minus secrets
export function sanitizeValues(typeId, values) {
  const type = QR_TYPE_MAP[typeId];
  if (!type) return null;
  const v = values && typeof values === "object" ? values : {};
  const secrets = SECRET_FIELDS[typeId] ?? [];
  const out = {};
  for (const [name, fallback] of Object.entries(type.defaults)) {
    const value = v[name];
    if (secrets.includes(name)) out[name] = fallback;
    else if (typeof value !== typeof fallback) out[name] = fallback;
    else out[name] = typeof value === "string" ? value.slice(0, MAX_FIELD_LENGTH) : value;
  }
  return out;
}

function sanitizeEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const values = sanitizeValues(raw.typeId, raw.values);
  if (!values) return null;
  if (typeof raw.id !== "string" || !raw.id) return null;
  return {
    id: raw.id,
    typeId: raw.typeId,
    values,
    style: sanitizeStyle(raw.style),
    hasLogo: raw.hasLogo === true,
    secretOmitted: raw.secretOmitted === true,
    savedAt: inRange(raw.savedAt, 0, Number.MAX_SAFE_INTEGER) ? raw.savedAt : 0,
  };
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

function newId() {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch {
    // fall through
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// A history entry for the current design. Returns null for an unknown type.
export function createEntry({ typeId, values, style, now = Date.now(), id = newId() }) {
  const clean = sanitizeValues(typeId, values);
  if (!clean) return null;
  const secrets = SECRET_FIELDS[typeId] ?? [];
  return {
    id,
    typeId,
    values: clean,
    style: sanitizeStyle(style),
    hasLogo: Boolean(style?.logo),
    secretOmitted: secrets.some((name) => typeof values?.[name] === "string" && values[name] !== ""),
    savedAt: now,
  };
}

// Two entries with the same key describe the same code. Key order is fixed by
// the sanitizers, so JSON.stringify is stable here.
export const entryKey = (entry) => JSON.stringify([entry.typeId, entry.values, entry.style, entry.hasLogo]);

// Put an entry first, replacing an identical older one, and keep the newest `max`
export function addEntry(entries, entry, max = MAX_ENTRIES) {
  const key = entryKey(entry);
  return [entry, ...entries.filter((e) => entryKey(e) !== key)].slice(0, max);
}

export const removeEntry = (entries, id) => entries.filter((e) => e.id !== id);

// ---------------------------------------------------------------------------
// Load and save
// ---------------------------------------------------------------------------

// Read the history. A missing, corrupt or future-version value gives [].
export function loadHistory(storage) {
  if (!storage) return [];
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  // Version 1 is the only schema so far; add migrations here when it changes
  if (!parsed || parsed.version !== SCHEMA_VERSION || !Array.isArray(parsed.items)) return [];
  const seenIds = new Set();
  const seenKeys = new Set();
  const items = [];
  for (const item of parsed.items) {
    const entry = sanitizeEntry(item);
    if (!entry || seenIds.has(entry.id) || seenKeys.has(entryKey(entry))) continue;
    seenIds.add(entry.id);
    seenKeys.add(entryKey(entry));
    items.push(entry);
    if (items.length === MAX_ENTRIES) break;
  }
  return items;
}

// Write the history. When storage is full, older entries are dropped until it
// fits. Returns { ok, items, reason } where items is what was actually saved
// (or the full list when nothing could be saved, so the session keeps it).
export function saveHistory(storage, entries) {
  if (!storage) return { ok: false, items: entries, reason: "unavailable" };
  let items = entries;
  for (;;) {
    try {
      if (items.length === 0) storage.removeItem(STORAGE_KEY);
      else storage.setItem(STORAGE_KEY, JSON.stringify({ version: SCHEMA_VERSION, items }));
      return { ok: true, items };
    } catch (err) {
      if (!isQuotaError(err)) return { ok: false, items: entries, reason: "error" };
      if (items.length <= 1) return { ok: false, items: entries, reason: "full" };
      items = items.slice(0, Math.ceil(items.length / 2));
    }
  }
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

const clip = (text, max = 60) => {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

// A short human label for a card, never containing a secret
export function entryLabel(entry) {
  const v = entry.values;
  switch (entry.typeId) {
    case "url":
      return clip(v.url.replace(/^https?:\/\//i, "").replace(/\/$/, "")) || "Link";
    case "text":
      return clip(v.text) || "Text";
    case "wifi":
      return clip(v.ssid) || "Wi-Fi network";
    case "contact":
      return clip([v.firstName, v.lastName].join(" ")) || clip(v.organization) || "Contact";
    case "email":
      return clip(v.to) || "Email";
    case "sms":
    case "phone":
      return clip(v.phone) || QR_TYPE_MAP[entry.typeId].label;
    default:
      return "QR code";
  }
}

const UNITS = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

// "just now", "5 min. ago", "yesterday"
export function timeAgo(timestamp, now = Date.now(), locale) {
  const seconds = Math.round((timestamp - now) / 1000);
  if (!timestamp || Math.abs(seconds) < 60) return "just now";
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return "just now";
}
