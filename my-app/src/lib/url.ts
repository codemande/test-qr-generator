// Add https:// when the user typed a bare domain like "google.com"
export function normalizeUrl(input: string | null | undefined): string {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function isValidUrl(value: string): boolean {
  try {
    const u = new URL(value);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return u.hostname === "localhost" || u.hostname.includes(".");
  } catch {
    return false;
  }
}

export const MAX_URL_LENGTH = 2048;

// Returns an error message for the raw input, or "" when it is usable
export function validateUrlInput(input: string): string {
  const normalized = normalizeUrl(input);
  if (!normalized) return "Enter a URL to generate a QR code.";
  if (normalized.length > MAX_URL_LENGTH) {
    return `That URL is too long (max ${MAX_URL_LENGTH} characters).`;
  }
  if (!isValidUrl(normalized)) {
    return "That doesn't look like a valid URL. Try something like example.com";
  }
  return "";
}

// A short, filesystem-safe name for downloads, based on the URL's host
export function fileNameFor(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return `qr-${host.replace(/[^a-z0-9.-]/gi, "-")}`;
  } catch {
    return "qr-code";
  }
}
