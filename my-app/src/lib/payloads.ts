// Pure payload builders and validators for each QR code type.
// Nothing here touches the DOM, so every function is unit-testable.

import { isValidUrl, normalizeUrl } from "./url";
import type {
  ContactValues,
  EcLevel,
  EmailValues,
  FieldErrors,
  Option,
  PhoneValues,
  SmsValues,
  TextValues,
  WifiEncryption,
  WifiValues,
} from "./models";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

export function isValidEmail(value: string): boolean {
  const v = value.trim();
  return v.length <= 254 && EMAIL_PATTERN.test(v);
}

// Strip spacing and punctuation people type in phone numbers, keep a leading "+"
export function normalizePhone(value: string): string {
  const trimmed = value.trim();
  const plus = trimmed.startsWith("+") ? "+" : "";
  return plus + trimmed.replace(/[\s().\-/+]/g, "");
}

// E.164 allows at most 15 digits; short codes can be 3 digits
export function isValidPhone(value: string): boolean {
  return /^\+?[0-9]{3,15}$/.test(normalizePhone(value));
}

export function utf8Length(value: string): number {
  return new TextEncoder().encode(value).length;
}

const normalizeNewlines = (value: string): string => value.replace(/\r\n?/g, "\n");

const isBlank = (value: string): boolean => value.trim() === "";

// ---------------------------------------------------------------------------
// Wi-Fi: WIFI:T:WPA;S:<ssid>;P:<password>;H:true;;
// ---------------------------------------------------------------------------

export const WIFI_ENCRYPTIONS: readonly Option<WifiEncryption>[] = [
  { value: "WPA", label: "WPA / WPA2 / WPA3" },
  { value: "WEP", label: "WEP (legacy)" },
  { value: "nopass", label: "None (open network)" },
];

// Backslash-escape the characters that are special in the Wi-Fi format
export function escapeWifi(value: string): string {
  return value.replace(/([\\;,:"])/g, "\\$1");
}

export function buildWifi({
  ssid = "",
  password = "",
  encryption = "WPA",
  hidden = false,
}: Partial<WifiValues> = {}): string {
  const type = WIFI_ENCRYPTIONS.some((e) => e.value === encryption) ? encryption : "WPA";
  let payload = `WIFI:T:${type};S:${escapeWifi(ssid)};`;
  if (type !== "nopass") payload += `P:${escapeWifi(password)};`;
  if (hidden) payload += "H:true;";
  return `${payload};`;
}

export function validateWifi({
  ssid = "",
  password = "",
  encryption = "WPA",
}: Partial<WifiValues> = {}): FieldErrors<WifiValues> {
  const errors: FieldErrors<WifiValues> = {};
  if (ssid === "") errors.ssid = "Enter the network name.";
  else if (utf8Length(ssid) > 32) errors.ssid = "Network names are at most 32 bytes long.";

  if (encryption === "WPA") {
    if (password === "") errors.password = "Enter the Wi-Fi password.";
    else if (!(/^[0-9a-f]{64}$/i.test(password) || (password.length >= 8 && password.length <= 63))) {
      errors.password = "WPA passwords are 8 to 63 characters long.";
    }
  } else if (encryption === "WEP") {
    if (password === "") errors.password = "Enter the Wi-Fi password.";
    else if (!([5, 13].includes(password.length) || /^([0-9a-f]{10}|[0-9a-f]{26})$/i.test(password))) {
      errors.password = "WEP keys are 5 or 13 characters, or 10 or 26 hex digits.";
    }
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Contact: vCard 3.0 (RFC 2426)
// ---------------------------------------------------------------------------

// Escape a vCard text value: backslash, comma, semicolon and newlines
export function escapeVcard(value: string): string {
  return normalizeNewlines(value)
    .trim()
    .replace(/\\/g, "\\\\")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;")
    .replace(/\n/g, "\\n");
}

export function buildVcard({
  firstName = "",
  lastName = "",
  organization = "",
  title = "",
  phone = "",
  email = "",
  website = "",
  address = "",
}: Partial<ContactValues> = {}): string {
  const first = escapeVcard(firstName);
  const last = escapeVcard(lastName);
  const org = escapeVcard(organization);
  const fullName = [first, last].filter(Boolean).join(" ") || org;

  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${last};${first};;;`, `FN:${fullName}`];
  if (org) lines.push(`ORG:${org}`);
  if (!isBlank(title)) lines.push(`TITLE:${escapeVcard(title)}`);
  if (!isBlank(phone)) lines.push(`TEL;TYPE=CELL:${normalizePhone(phone)}`);
  if (!isBlank(email)) lines.push(`EMAIL;TYPE=INTERNET:${email.trim()}`);
  if (!isBlank(website)) lines.push(`URL:${normalizeUrl(website)}`);
  // Street goes in the third ADR component: PO box; extended; street; city; region; code; country
  if (!isBlank(address)) lines.push(`ADR;TYPE=WORK:;;${escapeVcard(address)};;;;`);
  lines.push("END:VCARD");
  return lines.join("\r\n");
}

export function validateVcard({
  firstName = "",
  lastName = "",
  organization = "",
  phone = "",
  email = "",
  website = "",
}: Partial<ContactValues> = {}): FieldErrors<ContactValues> {
  const errors: FieldErrors<ContactValues> = {};
  if (isBlank(firstName) && isBlank(lastName) && isBlank(organization)) {
    errors.firstName = "Enter a name or a company.";
  }
  if (!isBlank(phone) && !isValidPhone(phone)) errors.phone = "Enter a phone number like +1 555 123 4567.";
  if (!isBlank(email) && !isValidEmail(email)) errors.email = "Enter an email like name@example.com.";
  if (!isBlank(website) && !isValidUrl(normalizeUrl(website))) {
    errors.website = "Enter a website like example.com.";
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Email: mailto:<to>?subject=...&body=... (RFC 6068)
// ---------------------------------------------------------------------------

export function buildEmail({ to = "", subject = "", body = "" }: Partial<EmailValues> = {}): string {
  const params: string[] = [];
  if (!isBlank(subject)) params.push(`subject=${encodeURIComponent(subject.trim())}`);
  // RFC 6068 wants line breaks in the body as CRLF (%0D%0A)
  if (!isBlank(body)) params.push(`body=${encodeURIComponent(normalizeNewlines(body).replace(/\n/g, "\r\n"))}`);
  return `mailto:${to.trim()}${params.length ? `?${params.join("&")}` : ""}`;
}

export function validateEmail({ to = "" }: Partial<EmailValues> = {}): FieldErrors<EmailValues> {
  if (isBlank(to)) return { to: "Enter the recipient's email address." };
  if (!isValidEmail(to)) return { to: "Enter an email like name@example.com." };
  return {};
}

// ---------------------------------------------------------------------------
// SMS: SMSTO:<number>:<message>, understood by iOS and Android camera apps
// ---------------------------------------------------------------------------

export function buildSms({ phone = "", message = "" }: Partial<SmsValues> = {}): string {
  const number = normalizePhone(phone);
  const text = normalizeNewlines(message);
  return text.trim() ? `SMSTO:${number}:${text}` : `SMSTO:${number}`;
}

export function validateSms({ phone = "" }: Partial<SmsValues> = {}): FieldErrors<SmsValues> {
  if (isBlank(phone)) return { phone: "Enter the phone number to text." };
  if (!isValidPhone(phone)) return { phone: "Enter a phone number like +1 555 123 4567." };
  return {};
}

// ---------------------------------------------------------------------------
// Phone: tel:<number> (RFC 3966)
// ---------------------------------------------------------------------------

export function buildPhone({ phone = "" }: Partial<PhoneValues> = {}): string {
  return `tel:${normalizePhone(phone)}`;
}

export function validatePhone({ phone = "" }: Partial<PhoneValues> = {}): FieldErrors<PhoneValues> {
  if (isBlank(phone)) return { phone: "Enter the phone number to call." };
  if (!isValidPhone(phone)) return { phone: "Enter a phone number like +1 555 123 4567." };
  return {};
}

// ---------------------------------------------------------------------------
// Plain text
// ---------------------------------------------------------------------------

export function buildText({ text = "" }: Partial<TextValues> = {}): string {
  return normalizeNewlines(text);
}

export function validateText({ text = "" }: Partial<TextValues> = {}): FieldErrors<TextValues> {
  return isBlank(text) ? { text: "Enter the text to encode." } : {};
}

// ---------------------------------------------------------------------------
// QR capacity
// ---------------------------------------------------------------------------

// Byte-mode capacity of the largest QR code (version 40) per error-correction level
export const BYTE_CAPACITY: Readonly<Record<EcLevel, number>> = { L: 2953, M: 2331, Q: 1663, H: 1273 };

// Returns an error message when the payload cannot fit, or "" when it can
// A logo locks error correction at High, so the fix to suggest differs
export function capacityError(data: string, ecLevel: EcLevel, { hasLogo = false }: { hasLogo?: boolean } = {}): string {
  const capacity = BYTE_CAPACITY[ecLevel];
  const bytes = utf8Length(data);
  if (bytes <= capacity) return "";
  const fix = hasLogo
    ? "Shorten it, or remove the logo to allow lower error correction."
    : ecLevel === "L"
      ? "Shorten it."
      : "Shorten it or lower error correction under Advanced.";
  return `This is too long for one QR code (${bytes} of ${capacity} bytes at this error correction). ${fix}`;
}

// qr-code-styling encodes each JavaScript character as one byte (char code & 0xFF),
// which mangles anything outside Latin-1. Pre-encode to UTF-8 so every character
// is a single byte; QR scanners then decode the bytes as UTF-8.
export function toQrByteString(data: string): string {
  let out = "";
  for (const byte of new TextEncoder().encode(data)) {
    out += String.fromCharCode(byte);
  }
  return out;
}
