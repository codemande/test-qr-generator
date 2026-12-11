import { isAbortError } from "./errors";
import type { EcLevel } from "./models";

const REQUEST_TIMEOUT_MS = 60000;
export const WAKING_MESSAGE_DELAY_MS = 6000;

export const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Why a server request failed. `message` is always fit to show to the visitor. */
export type ApiErrorKind = "config" | "rate-limit" | "http" | "timeout" | "network";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  /** HTTP status, when the server answered */
  readonly status: number | undefined;

  constructor(kind: ApiErrorKind, message: string, options?: { status?: number; cause?: unknown }) {
    super(message, { cause: options?.cause });
    this.name = "ApiError";
    this.kind = kind;
    this.status = options?.status;
  }
}

// Error bodies from the API are JSON like { "error": "Invalid URL format" }
async function responseErrorMessage(response: Response): Promise<string> {
  try {
    const parsed: unknown = JSON.parse(await response.text());
    if (parsed !== null && typeof parsed === "object" && "error" in parsed) {
      const { error } = parsed;
      if (typeof error === "string" && error) return error;
    }
  } catch {
    // body was not JSON; fall through
  }
  return `Request failed (status ${response.status}).`;
}

/**
 * Seconds to wait from a Retry-After header: either delta-seconds ("120")
 * or an HTTP date. Returns null when missing or unreadable.
 */
export function parseRetryAfter(value: string | null | undefined, now = Date.now()): number | null {
  if (value == null) return null;
  const text = value.trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) return Number(text);
  const date = Date.parse(text);
  if (Number.isNaN(date)) return null;
  return Math.max(0, Math.ceil((date - now) / 1000));
}

function describeWait(seconds: number): string {
  if (seconds <= 1) return "a second";
  if (seconds < 60) return `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? "a minute" : `${minutes} minutes`;
}

// Friendly text for a 429, using Retry-After when the server sent one
export function rateLimitMessage(retryAfterHeader: string | null | undefined, now = Date.now()): string {
  const seconds = parseRetryAfter(retryAfterHeader, now);
  const wait = seconds == null ? "a few minutes" : `about ${describeWait(seconds)}`;
  return `You've made a lot of requests in a short time. Please try again in ${wait}.`;
}

/**
 * Ask the Express backend for a plain black-and-white PNG.
 * Resolves to a Blob, or throws an ApiError with a user-facing message.
 * Uses fetch rather than an HTTP library to keep the main bundle small.
 */
export interface FetchServerPngInput {
  url: string;
  margin: number;
  ecLevel: EcLevel;
  fetchImpl?: FetchLike;
}

export async function fetchServerPng({
  url,
  margin,
  ecLevel,
  fetchImpl = (input, init) => fetch(input, init),
}: FetchServerPngInput): Promise<Blob> {
  if (!API_URL) {
    throw new ApiError("config", "The server is not configured: VITE_API_URL is missing.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  let response: Response | undefined;
  try {
    response = await fetchImpl(`${API_URL}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, size: 10, margin, ec_level: ecLevel }),
      signal: controller.signal,
      credentials: "omit",
    });
    if (response.status === 429) {
      throw new ApiError("rate-limit", rateLimitMessage(response.headers.get("Retry-After")), { status: 429 });
    }
    if (!response.ok) {
      throw new ApiError("http", await responseErrorMessage(response), { status: response.status });
    }
    const blob = await response.blob();
    return new Blob([blob], { type: "image/png" });
  } catch (err) {
    console.error(err);
    if (response && !response.ok) throw err; // already a readable API message
    if (isAbortError(err)) {
      throw new ApiError("timeout", "The server took too long to respond. Please try again in a moment.", { cause: err });
    }
    throw new ApiError("network", "Could not reach the server. Check your connection and try again.", { cause: err });
  } finally {
    clearTimeout(timer);
  }
}

export function saveBlob(blob: Blob, fileName: string): void {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => {
    URL.revokeObjectURL(href);
  }, 1000);
}
