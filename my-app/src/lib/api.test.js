import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// API_URL is read at import time, so import the module after stubbing the env
async function loadApi(url = "https://api.test/") {
  vi.resetModules();
  vi.stubEnv("VITE_API_URL", url);
  return import("./api.js");
}

const pngResponse = () => new Response(new Blob(["png"]), { status: 200 });

describe("fetchServerPng", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("posts JSON to /generate and returns a PNG blob", async () => {
    const { fetchServerPng } = await loadApi();
    const fetchImpl = vi.fn().mockResolvedValue(pngResponse());
    const blob = await fetchServerPng({ url: "https://a.com", margin: 4, ecLevel: "H", fetchImpl });
    expect(blob.type).toBe("image/png");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.test/generate");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ url: "https://a.com", size: 10, margin: 4, ec_level: "H" });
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

  it("refuses to run without VITE_API_URL", async () => {
    const { fetchServerPng } = await loadApi("");
    await expect(fetchServerPng({ url: "x", margin: 4, ecLevel: "M", fetchImpl: vi.fn() })).rejects.toThrow(
      /not configured/
    );
  });
});
