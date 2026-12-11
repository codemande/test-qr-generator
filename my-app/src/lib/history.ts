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

import { isQrTypeId, QR_TYPE_MAP, qrTypeView } from "./qrTypes";
import { HEX_COLOR } from "./color";
import { CORNER_CENTER_STYLES, CORNER_FRAME_STYLES, DEFAULT_STYLE, DOT_STYLES, EC_LEVELS } from "./qr";
import type { FieldValues, Option, QrPayload, QrStyle, QrTypeId, QrValuesMap } from "./models";

/** The design as saved: everything except the logo image itself. */
export type SavedStyle = Omit<QrStyle, "logo">;

/** One saved code. A discriminated union on `typeId` (see QrPayload). */
export type HistoryEntry = QrPayload & {
  id: string;
  style: SavedStyle;
  /** The design had a logo, which is not stored */
  hasLogo: boolean;
  /** A secret (Wi-Fi password) was typed but left out */
  secretOmitted: boolean;
  /** Epoch milliseconds */
  savedAt: number;
};

/** What localStorage holds under STORAGE_KEY, version 1. */
export interface StoredHistoryV1 {
  version: 1;
  items: HistoryEntry[];
}

/** The subset of the Web Storage API the history needs, so tests can pass a fake. */
export type HistoryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type SaveProblem = "unavailable" | "full" | "error";

export type SaveResult = { ok: true; items: HistoryEntry[] } | { ok: false; items: HistoryEntry[]; reason: SaveProblem };

export const STORAGE_KEY = "qr-studio:history";
export const SCHEMA_VERSION: StoredHistoryV1["version"] = 1;
export const MAX_ENTRIES = 12;
// Long enough for any real text payload, short enough that 12 entries stay small
const MAX_FIELD_LENGTH = 4000;

// Fields that must never reach storage, by QR type
const SECRET_FIELDS: Partial<Record<QrTypeId, readonly string[]>> = { wifi: ["password"] };

// ---------------------------------------------------------------------------
// Storage access
// ---------------------------------------------------------------------------

// The browser's localStorage, or null when it is missing or blocked
export function getBrowserStorage(): HistoryStorage | null {
  try {
    // Missing outside browsers; reading it can also throw where storage is blocked
    const storage = globalThis.localStorage as Storage | undefined;
    if (!storage) return null;
    const probe = `${STORAGE_KEY}:probe`;
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

function isQuotaError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const { name, code } = err as { name?: unknown; code?: unknown };
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" || code === 22 || code === 1014;
}

/** Fields of an untrusted object, or an empty record for anything else. */
const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};

// ---------------------------------------------------------------------------
// Sanitizing: applied when saving and again when loading, so tampered or
// outdated data can never put unexpected values into the editor
// ---------------------------------------------------------------------------

// The value when it is one of the options, else the fallback
function pick<T extends string>(options: readonly Option<T>[], value: unknown, fallback: T): T {
  return options.find((o) => o.value === value)?.value ?? fallback;
}

const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

const hexOr = (value: unknown, fallback: string): string =>
  typeof value === "string" && HEX_COLOR.test(value) ? value.toLowerCase() : fallback;

// The style without the logo image, every value checked against the editor's options.
// Key order is fixed here, which keeps entryKey() stable.
export function sanitizeStyle(style: unknown): SavedStyle {
  const s = asRecord(style);
  return {
    dotType: pick(DOT_STYLES, s.dotType, DEFAULT_STYLE.dotType),
    cornerFrameType: pick(CORNER_FRAME_STYLES, s.cornerFrameType, DEFAULT_STYLE.cornerFrameType),
    cornerCenterType: pick(CORNER_CENTER_STYLES, s.cornerCenterType, DEFAULT_STYLE.cornerCenterType),
    ecLevel: pick(EC_LEVELS, s.ecLevel, DEFAULT_STYLE.ecLevel),
    fg: hexOr(s.fg, DEFAULT_STYLE.fg),
    bg: hexOr(s.bg, DEFAULT_STYLE.bg),
    margin: inRange(s.margin, 0, 40) ? s.margin : DEFAULT_STYLE.margin,
    logoSize: inRange(s.logoSize, 0.15, 0.4) ? s.logoSize : DEFAULT_STYLE.logoSize,
    logoClearBackground:
      typeof s.logoClearBackground === "boolean" ? s.logoClearBackground : DEFAULT_STYLE.logoClearBackground,
  };
}

// Only the fields the type knows, with the type's own value types, minus secrets
export function sanitizeValues<K extends QrTypeId>(typeId: K, values: unknown): QrValuesMap[K];
export function sanitizeValues(typeId: unknown, values: unknown): QrPayload["values"] | null;
export function sanitizeValues(typeId: unknown, values: unknown): QrPayload["values"] | null {
  if (!isQrTypeId(typeId)) return null;
  const type = qrTypeView(typeId);
  const v = asRecord(values);
  const secrets = SECRET_FIELDS[typeId] ?? [];
  const out: FieldValues = {};
  for (const [name, fallback] of Object.entries(type.defaults)) {
    const value = v[name];
    if (secrets.includes(name)) out[name] = fallback;
    else if (typeof value === "string" && typeof fallback === "string") out[name] = value.slice(0, MAX_FIELD_LENGTH);
    else if (typeof value === "boolean" && typeof fallback === "boolean") out[name] = value;
    else out[name] = fallback;
  }
  // Every key of the type's defaults is present with the default's value type
  return out as QrPayload["values"];
}

/** Pair a type id with values that were sanitized for that type. */
const payloadOf = <K extends QrTypeId>(typeId: K, values: QrValuesMap[K]): QrPayload =>
  // TypeScript cannot correlate K across the two fields; sanitizeValues guarantees it
  ({ typeId, values }) as QrPayload;

function sanitizeEntry(raw: unknown): HistoryEntry | null {
  const r = asRecord(raw);
  const { typeId } = r;
  if (!isQrTypeId(typeId)) return null;
  if (typeof r.id !== "string" || !r.id) return null;
  return {
    id: r.id,
    ...payloadOf(typeId, sanitizeValues(typeId, r.values)),
    style: sanitizeStyle(r.style),
    hasLogo: r.hasLogo === true,
    secretOmitted: r.secretOmitted === true,
    savedAt: inRange(r.savedAt, 0, Number.MAX_SAFE_INTEGER) ? r.savedAt : 0,
  };
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

function newId(): string {
  try {
    // crypto is missing in old browsers, and randomUUID outside secure contexts
    const crypto = globalThis.crypto as Crypto | undefined;
    if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  } catch {
    // fall through
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// A history entry for the current design. Returns null for an unknown type.
export interface CreateEntryInput {
  typeId: QrTypeId;
  /** The form's values; anything that doesn't fit the type is dropped */
  values: Readonly<Record<string, unknown>>;
  style: QrStyle | SavedStyle;
  now?: number;
  id?: string;
}

export function createEntry({ typeId, values, style, now = Date.now(), id = newId() }: CreateEntryInput): HistoryEntry | null {
  // Unknown ids can still arrive from untyped callers
  if (!isQrTypeId(typeId)) return null;
  const secrets = SECRET_FIELDS[typeId] ?? [];
  return {
    id,
    ...payloadOf(typeId, sanitizeValues(typeId, values)),
    style: sanitizeStyle(style),
    hasLogo: "logo" in style && Boolean(style.logo),
    secretOmitted: secrets.some((name) => typeof values[name] === "string" && values[name] !== ""),
    savedAt: now,
  };
}

// Two entries with the same key describe the same code. Key order is fixed by
// the sanitizers, so JSON.stringify is stable here.
export const entryKey = (entry: HistoryEntry): string => JSON.stringify([entry.typeId, entry.values, entry.style, entry.hasLogo]);

// Put an entry first, replacing an identical older one, and keep the newest `max`
export function addEntry(entries: readonly HistoryEntry[], entry: HistoryEntry, max = MAX_ENTRIES): HistoryEntry[] {
  const key = entryKey(entry);
  return [entry, ...entries.filter((e) => entryKey(e) !== key)].slice(0, max);
}

export const removeEntry = (entries: readonly HistoryEntry[], id: string): HistoryEntry[] => entries.filter((e) => e.id !== id);

// ---------------------------------------------------------------------------
// Load and save
// ---------------------------------------------------------------------------

// Read the history. A missing, corrupt or future-version value gives [].
export function loadHistory(storage: HistoryStorage | null): HistoryEntry[] {
  if (!storage) return [];
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  // Version 1 is the only schema so far; add migrations here when it changes
  const { version, items: storedItems } = asRecord(parsed);
  if (version !== SCHEMA_VERSION || !Array.isArray(storedItems)) return [];
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const items: HistoryEntry[] = [];
  for (const item of storedItems as unknown[]) {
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
export function saveHistory(storage: HistoryStorage | null, entries: HistoryEntry[]): SaveResult {
  if (!storage) return { ok: false, items: entries, reason: "unavailable" };
  let items = entries;
  for (;;) {
    try {
      const stored: StoredHistoryV1 = { version: SCHEMA_VERSION, items };
      if (items.length === 0) storage.removeItem(STORAGE_KEY);
      else storage.setItem(STORAGE_KEY, JSON.stringify(stored));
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

const clip = (text: string, max = 60): string => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

// A short human label for a card, never containing a secret
export function entryLabel(entry: QrPayload): string {
  switch (entry.typeId) {
    case "url":
      return clip(entry.values.url.replace(/^https?:\/\//i, "").replace(/\/$/, "")) || "Link";
    case "text":
      return clip(entry.values.text) || "Text";
    case "wifi":
      return clip(entry.values.ssid) || "Wi-Fi network";
    case "contact": {
      const v = entry.values;
      return clip([v.firstName, v.lastName].join(" ")) || clip(v.organization) || "Contact";
    }
    case "email":
      return clip(entry.values.to) || "Email";
    case "sms":
    case "phone":
      return clip(entry.values.phone) || QR_TYPE_MAP[entry.typeId].label;
  }
}

const UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

// "just now", "5 min. ago", "yesterday"
export function timeAgo(timestamp: number, now = Date.now(), locale?: string): string {
  const seconds = Math.round((timestamp - now) / 1000);
  if (!timestamp || Math.abs(seconds) < 60) return "just now";
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return "just now";
}
