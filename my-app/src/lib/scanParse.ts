// Turn the text inside a scanned QR code into something people can act on.
// Pure functions only (no DOM), so every format here is unit-tested.
//
// parseScan(raw) returns:
//   { kind, raw, ...details, generator: { typeId, values } }
// where kind is "url" | "wifi" | "contact" | "email" | "sms" | "phone" | "text",
// and generator holds values ready for the matching form in lib/qrTypes.ts.

import type { QrPayload, QrTypeId, WifiEncryption } from "./models";

/** Values for the generator form of one type, from a scan. */
type Generator<K extends QrTypeId> = Extract<QrPayload, { typeId: K }>;

export type UrlWarning = "credentials" | "punycode" | "insecure";

export interface InspectedUrl {
  href: string;
  host: string;
  protocol: "http" | "https";
  warnings: UrlWarning[];
}

export interface ScanUrl extends InspectedUrl {
  kind: "url";
  generator: Generator<"url">;
}

export interface ScanWifi {
  kind: "wifi";
  ssid: string;
  password: string;
  /** Human label such as "WPA2" or "None (open network)" */
  security: string;
  encryption: WifiEncryption;
  hidden: boolean;
  generator: Generator<"wifi">;
}

export interface ScanContact {
  kind: "contact";
  name: string;
  organization: string;
  title: string;
  phones: string[];
  emails: string[];
  urls: string[];
  addresses: string[];
  generator: Generator<"contact">;
}

export interface ScanEmail {
  kind: "email";
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  generator: Generator<"email">;
}

export interface ScanSms {
  kind: "sms";
  number: string;
  message: string;
  generator: Generator<"sms">;
}

export interface ScanPhone {
  kind: "phone";
  number: string;
  generator: Generator<"phone">;
}

export interface ScanText {
  kind: "text";
  /** Scheme of a non-web link shown as text ("javascript", "ftp"…), else "" */
  scheme: string;
  generator: Generator<"text">;
}

type ParsedFields = ScanUrl | ScanWifi | ScanContact | ScanEmail | ScanSms | ScanPhone | ScanText;

/** A decoded QR code. A discriminated union on `kind`; `raw` is the text as scanned. */
export type ParsedScan = ParsedFields & { raw: string };

export type ScanKind = ParsedScan["kind"];

interface RawField {
  key: string;
  /** Value with backslash escapes removed */
  value: string;
  /** Value as written */
  raw: string;
}

type FieldMap = Partial<Record<string, Omit<RawField, "key">[]>>;

interface ContactCard {
  fn: string;
  first: string;
  last: string;
  organization: string;
  title: string;
  phones: string[];
  emails: string[];
  urls: string[];
  addresses: string[];
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const startsWith = (text: string, prefix: string): boolean => text.slice(0, prefix.length).toUpperCase() === prefix.toUpperCase();

// decodeURIComponent that never throws on malformed escapes like "%E0%A4%A"
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// Keep what a dialer understands: digits, a leading "+", and * # for service codes
export function cleanPhone(value: string): string {
  const trimmed = value.trim();
  const plus = trimmed.startsWith("+") ? "+" : "";
  return plus + trimmed.replace(/[^0-9*#]/g, "");
}

// Split "K:v;K:v;;" style payloads (Wi-Fi, MECARD, MATMSG) on unescaped ";".
// Returns [{ key, value, raw }] where value has backslash escapes removed.
export function splitFields(body: string): RawField[] {
  const fields: RawField[] = [];
  let raw = "";
  let escaped = false;
  const flush = () => {
    if (raw !== "") {
      const colon = findUnescaped(raw, ":");
      if (colon > 0) {
        const rawValue = raw.slice(colon + 1);
        fields.push({ key: raw.slice(0, colon).trim().toUpperCase(), value: unescapeBackslashes(rawValue), raw: rawValue });
      }
    }
    raw = "";
  };
  for (const ch of body) {
    if (escaped) {
      raw += ch;
      escaped = false;
    } else if (ch === "\\") {
      raw += ch;
      escaped = true;
    } else if (ch === ";") {
      flush();
    } else {
      raw += ch;
    }
  }
  flush();
  return fields;
}

function findUnescaped(text: string, target: string): number {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === target) return i;
  }
  return -1;
}

const unescapeBackslashes = (value: string): string => value.replace(/\\(.)/g, "$1");

const fieldMap = (fields: readonly RawField[]): FieldMap => {
  const map: FieldMap = {};
  for (const { key, value, raw } of fields) {
    (map[key] ??= []).push({ value, raw });
  }
  return map;
};

const first = (map: FieldMap, key: string): string => map[key]?.[0]?.value ?? "";

// ---------------------------------------------------------------------------
// Links: only http and https are ever offered as clickable
// ---------------------------------------------------------------------------

// Schemes that must never be opened from a scan, even by a click
const DANGEROUS_SCHEMES = new Set(["javascript", "data", "vbscript", "file", "blob", "intent", "about", "chrome"]);

// Returns { href, host, protocol, warnings } for a safe web link, else null
export function inspectUrl(text: string): InspectedUrl | null {
  const trimmed = text.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return null;
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!u.hostname) return null;

  const warnings: UrlWarning[] = [];
  if (u.username || u.password) warnings.push("credentials");
  if (u.hostname.split(".").some((label) => label.startsWith("xn--"))) warnings.push("punycode");
  if (u.protocol === "http:") warnings.push("insecure");
  return { href: u.href, host: u.hostname, protocol: u.protocol === "http:" ? "http" : "https", warnings };
}

// Plain-language explanations shown above the Open button
export const URL_WARNING_TEXT: Readonly<Record<UrlWarning, string>> = {
  credentials:
    "This link contains a user name before the @ sign, a trick used to disguise the real site. The real site is the one shown above.",
  punycode:
    "The site name uses international characters that can imitate a familiar brand. Check the address carefully.",
  insecure: "This link is not encrypted (http). Avoid entering passwords or payment details on it.",
};

// The scheme of text that looks like a non-web link, such as "javascript:" or "ftp://"
export function otherScheme(text: string): string {
  const match = /^([a-z][a-z0-9+.-]*):(\/\/)?/i.exec(text.trim());
  if (!match) return "";
  const scheme = (match[1] ?? "").toLowerCase();
  return DANGEROUS_SCHEMES.has(scheme) || match[2] ? scheme : "";
}

// ---------------------------------------------------------------------------
// Wi-Fi: WIFI:T:WPA;S:<ssid>;P:<password>;H:true;;
// ---------------------------------------------------------------------------

const WIFI_SECURITY: Partial<Record<string, string>> = {
  WPA: "WPA",
  WPA2: "WPA2",
  WPA3: "WPA3",
  SAE: "WPA3",
  "WPA2-EAP": "WPA2 Enterprise",
  WEP: "WEP",
  NOPASS: "None (open network)",
};

// A value quoted as "..." (an older way to mark text that looks like hex) loses its quotes
function wifiValue(entry: Omit<RawField, "key"> | undefined): string {
  if (!entry) return "";
  const { raw, value } = entry;
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"') && !raw.endsWith('\\"')) {
    return unescapeBackslashes(raw.slice(1, -1));
  }
  return value;
}

export function parseWifi(text: string): ScanWifi | null {
  if (!startsWith(text, "WIFI:")) return null;
  const map = fieldMap(splitFields(text.slice(5)));
  const ssid = wifiValue(map.S?.[0]);
  if (!ssid) return null;
  const password = wifiValue(map.P?.[0]);
  const type = first(map, "T").trim().toUpperCase();
  const hidden = /^(true|1|yes)$/i.test(first(map, "H").trim());

  // The generator offers WPA (any version), WEP or none
  let encryption: WifiEncryption;
  if (type === "WEP") encryption = "WEP";
  else if (type === "NOPASS" || (type === "" && password === "")) encryption = "nopass";
  else encryption = "WPA";

  const security = WIFI_SECURITY[type] ?? (type ? type : encryption === "nopass" ? "None (open network)" : "WPA");
  return {
    kind: "wifi",
    ssid,
    password: encryption === "nopass" ? "" : password,
    security,
    encryption,
    hidden,
    generator: {
      typeId: "wifi",
      values: { ssid, encryption, password: encryption === "nopass" ? "" : password, hidden },
    },
  };
}

// ---------------------------------------------------------------------------
// Contacts: vCard 2.1 / 3.0 / 4.0, and the shorter MECARD format
// ---------------------------------------------------------------------------

// Undo vCard text escaping: \n newline, \, \; \\ and \:
const unescapeVcard = (value: string): string =>
  value.replace(/\\([nN,;:\\])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));

// Split on ";" that is not escaped, keeping each part's escapes for unescapeVcard
function splitComponents(value: string): string[] {
  const parts: string[] = [];
  let current = "";
  for (let i = 0; i < value.length; i += 1) {
    const ch = value.charAt(i);
    if (ch === "\\" && i + 1 < value.length) {
      current += ch + (value[i + 1] ?? "");
      i += 1;
    } else if (ch === ";") {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

// vCard 2.1 phones sometimes write values as QUOTED-PRINTABLE UTF-8
export function decodeQuotedPrintable(value: string): string {
  const joined = value.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < joined.length; i += 1) {
    if (joined[i] === "=" && /^[0-9A-F]{2}$/i.test(joined.slice(i + 1, i + 3))) {
      bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      for (const b of new TextEncoder().encode(joined[i] ?? "")) bytes.push(b);
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

// Index of the colon that ends the property name and parameters (quoted params may contain ":")
function propertyColon(line: string): number {
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ":" && !quoted) return i;
  }
  return -1;
}

const joinName = (...parts: string[]): string => parts.map((p) => p.trim()).filter(Boolean).join(" ");

export function parseVcard(text: string): ScanContact | null {
  if (!startsWith(text.trimStart(), "BEGIN:VCARD")) return null;
  // Unfold continuation lines (RFC 6350 3.2)
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r\n|\r|\n/);
  const card: ContactCard = {
    fn: "",
    first: "",
    last: "",
    organization: "",
    title: "",
    phones: [],
    emails: [],
    urls: [],
    addresses: [],
  };

  for (let i = 0; i < lines.length; i += 1) {
    let rawLine = lines[i] ?? "";
    // Quoted-printable values continue on the next line after a trailing "=" (soft break)
    if (/QUOTED-PRINTABLE/i.test(rawLine.slice(0, propertyColon(rawLine)))) {
      while (rawLine.endsWith("=") && i + 1 < lines.length) {
        i += 1;
        rawLine = rawLine.slice(0, -1) + (lines[i] ?? "");
      }
    }
    const colon = propertyColon(rawLine);
    if (colon <= 0) continue;
    const [nameWithGroup, ...params] = rawLine.slice(0, colon).split(";");
    const name = (nameWithGroup ?? "").replace(/^[^.]*\./, "").trim().toUpperCase();
    let value = rawLine.slice(colon + 1);
    if (params.some((p) => /ENCODING=QUOTED-PRINTABLE|^QUOTED-PRINTABLE$/i.test(p.trim()))) {
      value = decodeQuotedPrintable(value);
    }
    const parts = splitComponents(value).map(unescapeVcard);
    const whole = unescapeVcard(value).trim();

    switch (name) {
      case "FN":
        card.fn = whole;
        break;
      case "N":
        card.last = (parts[0] ?? "").trim();
        card.first = joinName(parts[1] ?? "", parts[2] ?? "");
        break;
      case "ORG":
        card.organization = joinName(...parts);
        break;
      case "TITLE":
        card.title = whole;
        break;
      case "TEL":
        if (whole) card.phones.push(whole.replace(/^tel:/i, ""));
        break;
      case "EMAIL":
        if (whole) card.emails.push(whole.replace(/^mailto:/i, ""));
        break;
      case "URL":
        if (whole) card.urls.push(whole);
        break;
      case "ADR": {
        const address = parts.map((p) => p.trim().replace(/\n+/g, ", ")).filter(Boolean).join(", ");
        if (address) card.addresses.push(address);
        break;
      }
      default:
    }
  }
  return contactResult(card);
}

export function parseMecard(text: string): ScanContact | null {
  if (!startsWith(text, "MECARD:")) return null;
  const map = fieldMap(splitFields(text.slice(7)));
  // N is "Last,First" in MECARD
  const [last = "", firstName = ""] = first(map, "N").split(",");
  const card: ContactCard = {
    fn: "",
    first: firstName.trim(),
    last: last.trim(),
    organization: first(map, "ORG").trim(),
    title: first(map, "TITLE").trim(),
    phones: (map.TEL ?? []).map((e) => e.value.trim()).filter(Boolean),
    emails: (map.EMAIL ?? []).map((e) => e.value.trim()).filter(Boolean),
    urls: (map.URL ?? []).map((e) => e.value.trim()).filter(Boolean),
    addresses: (map.ADR ?? []).map((e) => e.value.trim().replace(/\s*,\s*/g, ", ")).filter(Boolean),
  };
  return contactResult(card);
}

function contactResult(card: ContactCard): ScanContact | null {
  let { first: firstName, last } = card;
  // No N property: split the formatted name so the generator gets first and last
  if (!firstName && !last && card.fn && card.fn !== card.organization) {
    const words = card.fn.split(/\s+/);
    last = words.length > 1 ? (words.pop() ?? "") : "";
    firstName = words.join(" ");
  }
  const name = card.fn || joinName(firstName, last);
  if (!name && !card.organization && !card.phones.length && !card.emails.length) return null;

  return {
    kind: "contact",
    name,
    organization: card.organization,
    title: card.title,
    phones: card.phones,
    emails: card.emails,
    urls: card.urls,
    addresses: card.addresses,
    generator: {
      typeId: "contact",
      values: {
        firstName,
        lastName: last,
        organization: card.organization,
        title: card.title,
        phone: card.phones[0] ?? "",
        email: card.emails[0] ?? "",
        website: card.urls[0] ?? "",
        address: card.addresses[0] ?? "",
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Email: mailto: (RFC 6068) and the older MATMSG format
// ---------------------------------------------------------------------------

// Query string parser that keeps "+" literal, as RFC 6068 requires
function parseQuery(query: string): Partial<Record<string, string>> {
  const params: Partial<Record<string, string>> = {};
  for (const pair of query.split("&")) {
    if (!pair) continue;
    const eq = pair.indexOf("=");
    const key = safeDecode(eq < 0 ? pair : pair.slice(0, eq)).toLowerCase();
    const value = eq < 0 ? "" : safeDecode(pair.slice(eq + 1));
    if (!(key in params)) params[key] = value;
  }
  return params;
}

const splitAddresses = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);

const normalizeBody = (value: string): string => value.replace(/\r\n?/g, "\n");

export function parseMailto(text: string): ScanEmail | null {
  if (!startsWith(text, "mailto:")) return null;
  const rest = text.slice(7);
  const q = rest.indexOf("?");
  const params = q < 0 ? {} : parseQuery(rest.slice(q + 1));
  const to = [...splitAddresses(safeDecode(q < 0 ? rest : rest.slice(0, q))), ...splitAddresses(params.to)];
  return emailResult({ to, cc: splitAddresses(params.cc), subject: params.subject ?? "", body: params.body ?? "" });
}

export function parseMatmsg(text: string): ScanEmail | null {
  if (!startsWith(text, "MATMSG:")) return null;
  const map = fieldMap(splitFields(text.slice(7)));
  return emailResult({ to: splitAddresses(first(map, "TO")), cc: [], subject: first(map, "SUB"), body: first(map, "BODY") });
}

function emailResult({
  to,
  cc,
  subject,
  body,
}: {
  to: string[];
  cc: string[];
  subject: string;
  body: string;
}): ScanEmail {
  const cleanBody = normalizeBody(body);
  return {
    kind: "email",
    to,
    cc,
    subject,
    body: cleanBody,
    generator: { typeId: "email", values: { to: to[0] ?? "", subject, body: cleanBody } },
  };
}

// ---------------------------------------------------------------------------
// Phone and SMS
// ---------------------------------------------------------------------------

export function parseTel(text: string): ScanPhone | null {
  if (!startsWith(text, "tel:")) return null;
  // Drop parameters such as ;ext=12 from the dialable part
  const number = safeDecode(text.slice(4).split(";")[0] ?? "").trim();
  if (!cleanPhone(number).replace("+", "")) return null;
  return { kind: "phone", number, generator: { typeId: "phone", values: { phone: number } } };
}

export function parseSms(text: string): ScanSms | null {
  let number: string;
  let message = "";
  if (startsWith(text, "SMSTO:") || startsWith(text, "MMSTO:")) {
    // SMSTO:<number>:<message>, where the message may itself contain ":"
    const rest = text.slice(6);
    const colon = rest.indexOf(":");
    number = colon < 0 ? rest : rest.slice(0, colon);
    message = colon < 0 ? "" : rest.slice(colon + 1);
  } else if (startsWith(text, "sms:")) {
    // sms:<number>?body=<message> (RFC 5724), also sms:<number>;?body= and sms:<number>:<message>
    const rest = text.slice(4);
    const q = rest.indexOf("?");
    if (q >= 0) {
      number = safeDecode(rest.slice(0, q)).replace(/;$/, "");
      message = parseQuery(rest.slice(q + 1)).body ?? "";
    } else {
      const colon = rest.indexOf(":");
      number = safeDecode(colon < 0 ? rest : rest.slice(0, colon));
      message = colon < 0 ? "" : rest.slice(colon + 1);
    }
  } else {
    return null;
  }
  number = number.trim();
  if (!cleanPhone(number).replace("+", "")) return null;
  const body = normalizeBody(message);
  return { kind: "sms", number, message: body, generator: { typeId: "sms", values: { phone: number, message: body } } };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

const PARSERS: readonly ((text: string) => ParsedFields | null)[] = [parseWifi, parseVcard, parseMecard, parseMailto, parseMatmsg, parseTel, parseSms];

export function parseScan(raw: string | null | undefined): ParsedScan {
  const text = (raw ?? "").replace(/^\uFEFF/, "");
  const trimmed = text.trim();

  const link = inspectUrl(trimmed);
  if (link) {
    return { kind: "url", raw: text, ...link, generator: { typeId: "url", values: { url: trimmed } } };
  }

  for (const parse of PARSERS) {
    const result = parse(trimmed);
    if (result) return { ...result, raw: text };
  }

  return {
    kind: "text",
    raw: text,
    // A non-web link (javascript:, ftp://, ...) is shown as text and never made clickable
    scheme: otherScheme(trimmed),
    generator: { typeId: "text", values: { text } },
  };
}

// Short label for announcements and headings
export const KIND_LABELS: Readonly<Record<ScanKind, string>> = {
  url: "Link",
  wifi: "Wi-Fi network",
  contact: "Contact",
  email: "Email",
  sms: "Text message",
  phone: "Phone number",
  text: "Text",
};
