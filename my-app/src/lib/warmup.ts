// Wake the Render free-tier backend in the background so the "plain PNG via API"
// button responds quickly. Quiet by design: no errors reach the visitor.

export const WARMUP_ATTEMPTS = 4;
// Waits between attempts: a sleeping Render service usually needs 30-60 s to boot
export const WARMUP_BACKOFF_MS: readonly number[] = [5000, 8000, 10000];
// One request can hang while the server boots, so give each attempt time to succeed
export const WARMUP_TIMEOUT_MS = 25000;

export type WakeResult = "ready" | "offline" | "aborted";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const wait = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });

/**
 * GET {apiUrl}/health until one answers OK, at most `attempts` times.
 * Resolves to "ready", "offline" (every attempt failed) or "aborted".
 */
export interface WakeServerOptions {
  apiUrl: string;
  signal?: AbortSignal;
  attempts?: number;
  /** Waits between attempts; the last one repeats */
  backoff?: readonly number[];
  /** Per-attempt timeout */
  timeout?: number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export async function wakeServer({
  apiUrl,
  signal,
  attempts = WARMUP_ATTEMPTS,
  backoff = WARMUP_BACKOFF_MS,
  timeout = WARMUP_TIMEOUT_MS,
  fetchImpl = (input, init) => fetch(input, init),
  sleep = wait,
}: WakeServerOptions): Promise<WakeResult> {
  for (let i = 0; i < attempts; i++) {
    if (signal?.aborted) return "aborted";
    const attempt = new AbortController();
    const onAbort = () => attempt.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => attempt.abort(), timeout);
    try {
      const res = await fetchImpl(`${apiUrl}/health`, {
        signal: attempt.signal,
        cache: "no-store",
        credentials: "omit",
      });
      if (res.ok) return "ready";
    } catch {
      // Network error, CORS or timeout while the server boots: try again quietly
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
    if (i < attempts - 1) await sleep(backoff[Math.min(i, backoff.length - 1)] ?? 0, signal);
  }
  return signal?.aborted ? "aborted" : "offline";
}
