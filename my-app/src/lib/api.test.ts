import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FetchLike } from "./api";

// API_URL is read at import time, so import the module after stubbing the env
async function loadApi(url = "https://api.test/") {
  vi.resetModules();
  vi.stubEnv("VITE_API_URL", url);
  return import("./api");
}

const pngResponse = () => new Response(new Blob(["png"]), { status: 200 });

describe("fetchServerPng", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("posts JSON to /generate and returns a PNG blob", async () => {
    const { fetchServerPng } = await loadApi();
    const fetchImpl = vi.fn<FetchLike>().mockResolvedValue(pngResponse());
    const blob = await fetchServerPng({ url: "https://a.com", margin: 4, ecLevel: "H", fetchImpl });
    expect(blob.type).toBe("image/png");
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.test/generate");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ url: "https://a.com", size: 10, margin: 4, ec_level: "H" });
  });

  it("surfaces the API's own error message", async () => {
    const { fetchServerPng } = await loadApi();
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ error: "Invalid URL format" }), { status: 400 }));
    await expect(fetchServerPng({ url: "x", margin: 4, ecLevel: "M", fetchImpl })).rejects.toThrow(
      "Invalid URL format"
    );
  });

  it("falls back to the status code for non-JSON errors", async () => {
    const { fetchServerPng } = await loadApi();
    const fetchImpl = vi.fn().mockResolvedValue(new Response("Bad gateway", { status: 502 }));
    await expect(fetchServerPng({ url: "x", margin: 4, ecLevel: "M", fetchImpl })).rejects.toThrow(
      "Request failed (status 502)."
    );
  });

  it("explains network failures and timeouts in plain words", async () => {
    const { fetchServerPng } = await loadApi();
    const offline = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(fetchServerPng({ url: "x", margin: 4, ecLevel: "M", fetchImpl: offline })).rejects.toThrow(
      /Could not reach the server/
    );
    const timeout = vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError"));
    await expect(fetchServerPng({ url: "x", margin: 4, ecLevel: "M", fetchImpl: timeout })).rejects.toThrow(
      /took too long/
    );
  });

  it("turns a 429 into a friendly message that uses Retry-After", async () => {
    const { fetchServerPng } = await loadApi();
    const limited = (headers: Record<string, string>) =>
      vi.fn<FetchLike>().mockResolvedValue(
        new Response(JSON.stringify({ error: "Too many requests." }), { status: 429, headers })
      );
    await expect(
      fetchServerPng({ url: "x", margin: 4, ecLevel: "M", fetchImpl: limited({ "Retry-After": "540" }) })
    ).rejects.toThrow("You've made a lot of requests in a short time. Please try again in about 9 minutes.");
    await expect(
      fetchServerPng({ url: "x", margin: 4, ecLevel: "M", fetchImpl: limited({}) })
    ).rejects.toThrow("Please try again in a few minutes.");
  });

  it("refuses to run without VITE_API_URL", async () => {
    const { fetchServerPng } = await loadApi("");
    await expect(fetchServerPng({ url: "x", margin: 4, ecLevel: "M", fetchImpl: vi.fn() })).rejects.toThrow(
      /not configured/
    );
  });
});

describe("parseRetryAfter and rateLimitMessage", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");

  it("reads delta-seconds and HTTP dates", async () => {
    const { parseRetryAfter } = await loadApi();
    expect(parseRetryAfter("30")).toBe(30);
    expect(parseRetryAfter(" 0 ")).toBe(0);
    expect(parseRetryAfter("Thu, 01 Jan 2026 00:02:00 GMT", now)).toBe(120);
    expect(parseRetryAfter("Wed, 31 Dec 2025 23:00:00 GMT", now)).toBe(0);
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter("")).toBeNull();
    expect(parseRetryAfter("soon")).toBeNull();
  });

  it("describes the wait in plain words", async () => {
    const { rateLimitMessage } = await loadApi();
    expect(rateLimitMessage("1")).toMatch(/about a second\.$/);
    expect(rateLimitMessage("45")).toMatch(/about 45 seconds\.$/);
    expect(rateLimitMessage("60")).toMatch(/about a minute\.$/);
    expect(rateLimitMessage("61")).toMatch(/about 2 minutes\.$/);
    expect(rateLimitMessage(null)).toMatch(/a few minutes\.$/);
  });
});
