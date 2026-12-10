// Bulk mode: turn a CSV into a list of QR code jobs.
// Pure functions except parseCsv, which lazy-loads papaparse so the main bundle stays small.

import { QR_TYPE_MAP, slugify } from "./qrTypes.js";
import { BYTE_CAPACITY, isValidEmail, isValidPhone, utf8Length } from "./payloads.js";
import { isValidUrl, normalizeUrl } from "./url.js";

export const MAX_BULK_ROWS = 200;
export const MAX_CSV_BYTES = 1024 * 1024;
export const MAX_FILE_NAME_LENGTH = 80;

// QR types where one CSV cell is enough. `field` is the form field the cell fills.
export const BULK_TYPES = [
  { id: "url", field: "url", label: "Link", hint: "Website addresses, like example.com/menu" },
  { id: "text", field: "text", label: "Text", hint: "Any text, shown as is when scanned" },
  { id: "email", field: "to", label: "Email", hint: "Email addresses: scanning starts a new message" },
  { id: "phone", field: "phone", label: "Phone", hint: "Phone numbers: scanning starts a call" },
  { id: "sms", field: "phone", label: "SMS", hint: "Phone numbers: scanning starts a text message" },
];

export const BULK_TYPE_MAP = Object.fromEntries(BULK_TYPES.map((t) => [t.id, t]));

export const SAMPLE_CSV = [
  "url,file_name",
  "https://example.com,home-page",
  "example.com/menu,menu",
  "https://example.com/events?ref=poster,events-poster",
  '"https://example.com/search?q=qr,codes",search',
  "example.com/contact,",
].join("\r\n");

// ---------------------------------------------------------------------------
// Reading and parsing
// ---------------------------------------------------------------------------

// Bytes to text: UTF-8 (with or without BOM), UTF-16 with BOM, else Windows-1252
// (what older Excel versions save as "CSV").
export function decodeCsvBytes(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes); // drops a UTF-8 BOM
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

const stripBom = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
const isBlankRow = (cells) => cells.every((c) => String(c ?? "").trim() === "");

const DELIMITER_NAMES = { ",": "Comma", ";": "Semicolon", "\t": "Tab", "|": "Pipe" };

/**
 * Parse CSV text. Quoted fields, embedded commas, quotes and line breaks are
 * handled by papaparse, which also guesses the delimiter (comma, semicolon, tab, pipe).
 * @returns {Promise<{ rows: { line: number, cells: string[] }[], columnCount: number, delimiter: string, delimiterName: string, warnings: string[] }>}
 *   `line` is the record number in the file, counting from 1, so it matches spreadsheet rows.
 */
export async function parseCsv(text) {
  const { default: Papa } = await import("papaparse");
  const result = Papa.parse(stripBom(String(text ?? "")), { skipEmptyLines: false });
  const rows = [];
  result.data.forEach((cells, index) => {
    if (!isBlankRow(cells)) rows.push({ line: index + 1, cells: cells.map((c) => String(c ?? "")) });
  });
  const warnings = result.errors
    .filter((e) => e.code !== "UndetectableDelimiter" && e.type !== "FieldMismatch")
    .slice(0, 3)
    .map((e) => (Number.isInteger(e.row) ? `Row ${e.row + 1}: ${e.message}.` : `${e.message}.`));
  const delimiter = result.meta.delimiter || ",";
  return {
    rows,
    columnCount: rows.reduce((max, r) => Math.max(max, r.cells.length), 0),
    delimiter,
    delimiterName: DELIMITER_NAMES[delimiter] ?? "Custom",
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Header and column detection
// ---------------------------------------------------------------------------

const normalizeHeader = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ");

const CONTENT_HEADERS = [
  "url", "urls", "link", "links", "website", "web site", "site", "web address", "href", "target",
  "content", "data", "text", "value", "payload", "qr", "qr code", "qr content", "message",
  "email", "e mail", "email address", "mail", "to",
  "phone", "phone number", "tel", "telephone", "mobile", "cell", "number", "sms",
];
const NAME_HEADERS = [
  "file name", "filename", "file", "name", "label", "title", "id", "slug", "code", "sku", "output",
];

export const looksLikeUrl = (value) => {
  const v = String(value ?? "").trim();
  if (!v || /\s/.test(v)) return false;
  if (/^https?:\/\//i.test(v)) return isValidUrl(v);
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(v) && isValidUrl(normalizeUrl(v));
};
export const looksLikeEmail = (value) => isValidEmail(value);
export const looksLikePhone = (value) => {
  const v = String(value ?? "").trim();
  return /^[+\d\s().-]+$/.test(v) && (v.match(/\d/g) ?? []).length >= 7 && isValidPhone(v);
};
const looksLikeData = (v) => looksLikeUrl(v) || looksLikeEmail(v) || looksLikePhone(v);

/** Guess whether the first row holds column names rather than data. */
export function detectHeader(rows) {
  if (rows.length === 0) return false;
  const first = rows[0].cells;
  const known = new Set([...CONTENT_HEADERS, ...NAME_HEADERS]);
  if (first.some((c) => known.has(normalizeHeader(c)))) return true;
  if (first.some(looksLikeData)) return false;
  // Plain labels above data that looks like links, emails or phone numbers
  return rows.length > 1 && rows[1].cells.some(looksLikeData);
}

const columnLetter = (index) => {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

/** Labels for the column pickers: the header text when there is one, else "Column A". */
export function columnLabels(rows, columnCount, hasHeader) {
  const header = hasHeader ? (rows[0]?.cells ?? []) : [];
  return Array.from({ length: columnCount }, (_, i) => {
    const name = String(header[i] ?? "").trim();
    return name ? `${name} (column ${columnLetter(i)})` : `Column ${columnLetter(i)}`;
  });
}

const share = (values, test) => (values.length ? values.filter(test).length / values.length : 0);

/** Which QR type fits a column's values best. */
export function suggestType(values, headerName = "") {
  const h = normalizeHeader(headerName);
  const filled = values.map((v) => String(v ?? "").trim()).filter(Boolean);
  if (h === "sms") return "sms";
  if (share(filled, looksLikeUrl) >= 0.6) return "url";
  if (share(filled, looksLikeEmail) >= 0.6) return "email";
  if (share(filled, looksLikePhone) >= 0.6) return "phone";
  return filled.length ? "text" : "url";
}

/**
 * Pick the content column, an optional file-name column and a QR type.
 * @returns {{ contentColumn: number, nameColumn: number, typeId: string }}  nameColumn is -1 for none
 */
export function detectColumns(rows, columnCount, hasHeader) {
  const header = hasHeader ? (rows[0]?.cells ?? []).map(normalizeHeader) : [];
  const data = (hasHeader ? rows.slice(1) : rows).slice(0, 50);
  const values = (i) => data.map((r) => r.cells[i] ?? "");

  let contentColumn = -1;
  for (const name of CONTENT_HEADERS) {
    contentColumn = header.indexOf(name);
    if (contentColumn !== -1) break;
  }
  if (contentColumn === -1) {
    // The column where most values look like links, emails or phone numbers
    let best = 0;
    contentColumn = 0;
    for (let i = 0; i < columnCount; i++) {
      const score = share(values(i).filter((v) => v.trim()), looksLikeData);
      if (score > best) {
        best = score;
        contentColumn = i;
      }
    }
  }

  let nameColumn = -1;
  for (const name of NAME_HEADERS) {
    const i = header.indexOf(name);
    if (i !== -1 && i !== contentColumn) {
      nameColumn = i;
      break;
    }
  }

  return { contentColumn, nameColumn, typeId: suggestType(values(contentColumn), header[contentColumn]) };
}

// ---------------------------------------------------------------------------
// File names
// ---------------------------------------------------------------------------

const RESERVED_WINDOWS = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/**
 * Make a user-supplied name safe on Windows, macOS and Linux and inside ZIPs:
 * no path separators or reserved characters, no leading/trailing dots or spaces,
 * no reserved device names, at most MAX_FILE_NAME_LENGTH characters. Keeps letters
 * from any script. Returns `fallback` when nothing usable is left.
 */
export function sanitizeFileName(value, fallback = "qr-code") {
  let name = String(value ?? "")
    .normalize("NFC")
    .trim()
    .replace(/\.(png|svg|jpe?g|pdf)$/i, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.\s]+|[-.\s]+$/g, "");
  name = Array.from(name).slice(0, MAX_FILE_NAME_LENGTH).join("").replace(/[-.\s]+$/, "");
  if (!name) return fallback;
  if (RESERVED_WINDOWS.test(name.split(".")[0])) name = `_${name}`;
  return name;
}

/** Returns a function that hands out names not used before (case-insensitive): name, name-2, name-3… */
export function createNameDeduper() {
  const used = new Set();
  return (name) => {
    let candidate = name;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${name}-${n}`;
    used.add(candidate.toLowerCase());
    return candidate;
  };
}

// Automatic name when no file-name column is mapped (or its cell is empty)
function autoName(typeId, values, content, line) {
  if (typeId === "url") return QR_TYPE_MAP.url.fileName(values);
  const slug = slugify(content, 32);
  return slug ? `qr-${typeId}-${slug}` : `qr-row-${line}`;
}

// ---------------------------------------------------------------------------
// Rows to jobs
// ---------------------------------------------------------------------------

/**
 * Validate every data row and build the QR jobs. Invalid rows are reported, never fatal.
 * @returns {{ jobs: { line: number, data: string, fileName: string, content: string }[],
 *   errors: { line: number, message: string }[], dataRows: number, skipped: number }}
 *   `skipped` counts rows past MAX_BULK_ROWS that were left out.
 */
export function buildBulkJobs({
  rows,
  hasHeader,
  contentColumn,
  nameColumn = -1,
  typeId = "url",
  ecLevel = "M",
  hasLogo = false,
  limit = MAX_BULK_ROWS,
}) {
  const bulkType = BULK_TYPE_MAP[typeId] ?? BULK_TYPE_MAP.url;
  const type = QR_TYPE_MAP[bulkType.id];
  const level = hasLogo ? "H" : ecLevel;
  const capacity = BYTE_CAPACITY[level] ?? BYTE_CAPACITY.M;
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const unique = createNameDeduper();
  const jobs = [];
  const errors = [];

  for (const row of dataRows.slice(0, limit)) {
    const raw = row.cells[contentColumn] ?? "";
    const content = raw.trim();
    if (!content) {
      errors.push({ line: row.line, message: "The content cell is empty." });
      continue;
    }
    const values = { ...type.defaults, [bulkType.field]: content };
    const fieldErrors = type.validate(values);
    const firstError = fieldErrors[bulkType.field] ?? Object.values(fieldErrors)[0];
    if (firstError) {
      errors.push({ line: row.line, message: firstError });
      continue;
    }
    const data = type.build(values);
    const bytes = utf8Length(data);
    if (bytes > capacity) {
      errors.push({ line: row.line, message: `Too long for one QR code (${bytes} of ${capacity} bytes).` });
      continue;
    }
    const fallback = autoName(type.id, values, content, row.line);
    const wanted = nameColumn >= 0 ? sanitizeFileName(row.cells[nameColumn], "") : "";
    jobs.push({ line: row.line, data, content, fileName: unique(wanted || sanitizeFileName(fallback)) });
  }

  return { jobs, errors, dataRows: dataRows.length, skipped: Math.max(0, dataRows.length - limit) };
}

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

// Quote for CSV, and stop spreadsheets from running cells that start like formulas
export function csvCell(value) {
  let v = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** index.csv inside the ZIP: which file holds which content. */
export function buildManifest(jobs, extension, typeLabel) {
  const lines = [["file", "source_row", "type", "encoded_content"].join(",")];
  for (const job of jobs) {
    lines.push([`${job.fileName}.${extension}`, job.line, typeLabel, job.data].map(csvCell).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function zipFileName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `qr-codes-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.zip`;
}

const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));

const abortError = () => new DOMException("Bulk export cancelled", "AbortError");

/**
 * Render every job and pack the files into a ZIP (JSZip, lazy-loaded).
 * Yields to the event loop between codes so the page stays responsive.
 * @param {(job) => Promise<Blob|Uint8Array|ArrayBuffer>} options.render
 * @param {(done: number, total: number) => void} [options.onProgress]
 * @returns {Promise<Blob|Uint8Array>} a Blob in browsers ("uint8array" when blobs are unavailable)
 */
export async function buildZip({ jobs, render, extension, manifest, signal, onProgress }) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (let i = 0; i < jobs.length; i++) {
    if (signal?.aborted) throw abortError();
    const file = await render(jobs[i]);
    zip.file(`${jobs[i].fileName}.${extension}`, file);
    onProgress?.(i + 1, jobs.length);
    await nextTick();
  }
  if (signal?.aborted) throw abortError();
  if (manifest) zip.file("index.csv", manifest);
  const type = typeof Blob === "undefined" ? "uint8array" : "blob";
  // PNGs are already compressed; SVG text shrinks a lot
  const result = await zip.generateAsync({
    type,
    mimeType: "application/zip",
    compression: extension === "svg" ? "DEFLATE" : "STORE",
  });
  if (signal?.aborted) throw abortError();
  return result;
}
