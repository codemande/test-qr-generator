import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp, isAllowedOrigin, normalizeUrl, parseTrustProxy } from "./app.js";

/** JSON bodies the API answers with */
interface HealthBody {
  status: string;
  uptime: number;
}
interface ErrorBody {
  error: string;
  retryAfter?: number;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// supertest buffers image/png bodies, which is all we need to check the signature
const generate = (app: Express, body: Record<string, unknown>) => request(app).post("/generate").send(body);

describe("GET /health", () => {
  it("answers ok with uptime", async () => {
    const res = await request(createApp()).get("/health");
    expect(res.status).toBe(200);
    const body = res.body as HealthBody;
    expect(body.status).toBe("ok");
    expect(typeof body.uptime).toBe("number");
  });

  it("is not counted against the global budget", async () => {
    const app = createApp({ limits: { global: { limit: 1 } } });
    for (let i = 0; i < 5; i++) {
      expect((await request(app).get("/health")).status).toBe(200);
    }
  });

  it("still has a high safety cap", async () => {
    const app = createApp({ limits: { health: { limit: 2 } } });
    await request(app).get("/health");
    await request(app).get("/health");
    expect((await request(app).get("/health")).status).toBe(429);
  });
});

describe("POST /generate", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));
  afterEach(() => vi.restoreAllMocks());

  it("returns a PNG for a valid URL", async () => {
    const res = await generate(createApp(), { url: "https://example.com", size: 4, ec_level: "h" });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect((res.body as Buffer).subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  });

  it("adds https:// to scheme-less input", async () => {
    expect((await generate(createApp(), { url: "  example.com/path " })).status).toBe(200);
  });

  it.each([
    [{}, "URL is required"],
    [{ url: "   " }, "URL is required"],
    [{ url: "not a url" }, "Invalid URL format"],
    [{ url: "ftp://example.com" }, "Invalid URL format"],
    [{ url: "javascript://example.com" }, "Invalid URL format"],
    [{ url: "https://nodot" }, "Invalid URL format"],
    [{ url: `https://example.com/${"a".repeat(2100)}` }, "URL is too long (max 2048 characters)"],
    [{ url: "example.com", ec_level: "Z" }, "Error correction level must be one of L, M, Q, H"],
  ])("rejects %j with a JSON 400", async (body, error) => {
    const res = await generate(createApp(), body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error });
  });

  it("clamps out-of-range size and margin instead of failing", async () => {
    const res = await generate(createApp(), { url: "example.com", size: 999, margin: -5 });
    expect(res.status).toBe(200);
  });

  it("answers malformed JSON with a JSON 400", async () => {
    const res = await request(createApp())
      .post("/generate")
      .set("Content-Type", "application/json")
      .send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Request body must be valid JSON" });
  });

  it("rejects bodies over 10 KB with a JSON 413", async () => {
    const res = await generate(createApp(), { url: "example.com", pad: "x".repeat(11 * 1024) });
    expect(res.status).toBe(413);
    expect((res.body as ErrorBody).error).toMatch(/too large/);
  });
});

describe("unknown routes", () => {
  it("return a JSON 404", async () => {
    const res = await request(createApp()).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });
});

describe("CORS", () => {
  const app = createApp({ allowedOrigins: ["https://qr.example.com"] });
  const originHeader = async (origin: string): Promise<string | undefined> =>
    (await request(app).get("/health").set("Origin", origin)).headers["access-control-allow-origin"];

  it.each([
    "http://localhost:5173",
    "http://127.0.0.1:4173",
    "https://test-qr-generator.vercel.app",
    "https://my-app.vercel.app",
    "https://my-app-git-main-me.vercel.app",
    "https://qr.example.com",
  ])("allows %s", async (origin) => {
    expect(await originHeader(origin)).toBe(origin);
  });

  it.each([
    "https://evil.com",
    "https://vercel.app.evil.com",
    "https://my-app.vercel.app.evil.com",
    "http://my-app.vercel.app",
    "https://evilvercel.app",
  ])("gives no CORS header to %s", async (origin) => {
    expect(await originHeader(origin)).toBeUndefined();
  });

  it("answers preflights and exposes the rate-limit headers", async () => {
    const res = await request(app)
      .options("/generate")
      .set("Origin", "https://my-app.vercel.app")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "Content-Type");
    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-methods"]).toContain("POST");
    const exposed = (await request(app).get("/health").set("Origin", "https://my-app.vercel.app"))
      .headers["access-control-expose-headers"];
    expect(exposed).toContain("Retry-After");
  });

  it("matches origins with anchored patterns", () => {
    expect(isAllowedOrigin("https://a.vercel.app")).toBe(true);
    expect(isAllowedOrigin("https://a.vercel.app/")).toBe(false);
    expect(isAllowedOrigin("https://qr.example.com")).toBe(false);
  });
});

describe("rate limiting", () => {
  const ORIGIN = "https://my-app.vercel.app";

  it("returns a JSON 429 with Retry-After once /generate's budget is spent", async () => {
    const app = createApp({ limits: { generate: { limit: 2 } } });
    for (let i = 0; i < 2; i++) {
      const ok = await generate(app, { url: "example.com" });
      expect(ok.status).toBe(200);
      expect(ok.headers.ratelimit).toMatch(/"generate"; r=\d+; t=\d+/);
      expect(ok.headers["ratelimit-policy"]).toMatch(/"generate"; q=2; w=900/);
    }
    const res = await generate(app, { url: "example.com" }).set("Origin", ORIGIN);
    expect(res.status).toBe(429);
    const body = res.body as ErrorBody;
    expect(body.error).toMatch(/Too many requests/);
    const retryAfter = Number(res.headers["retry-after"]);
    expect(retryAfter).toBeGreaterThan(0);
    expect(body.retryAfter).toBe(retryAfter);
    // The browser can only read the 429 if CORS headers are on it too
    expect(res.headers["access-control-allow-origin"]).toBe(ORIGIN);
    expect(res.headers["x-ratelimit-limit"]).toBeUndefined();
  });

  it("counts invalid requests too, so validation errors can't be used to probe for free", async () => {
    const app = createApp({ limits: { generate: { limit: 1 } } });
    expect((await generate(app, { url: "" })).status).toBe(400);
    expect((await generate(app, { url: "" })).status).toBe(429);
  });

  it("does not charge CORS preflights", async () => {
    const app = createApp({ limits: { generate: { limit: 1 }, global: { limit: 1 } } });
    for (let i = 0; i < 3; i++) {
      await request(app)
        .options("/generate")
        .set("Origin", ORIGIN)
        .set("Access-Control-Request-Method", "POST");
    }
    expect((await generate(app, { url: "example.com" })).status).toBe(200);
  });

  it("applies a global budget to other routes", async () => {
    const app = createApp({ limits: { global: { limit: 1 } } });
    expect((await request(app).get("/nope")).status).toBe(404);
    expect((await request(app).get("/nope")).status).toBe(429);
  });

  it("limits each client IP separately behind a trusted proxy", async () => {
    const app = createApp({ trustProxy: 1, limits: { generate: { limit: 1 } } });
    const from = (ip: string) => generate(app, { url: "example.com" }).set("X-Forwarded-For", ip);
    expect((await from("203.0.113.1")).status).toBe(200);
    expect((await from("203.0.113.1")).status).toBe(429);
    expect((await from("203.0.113.2")).status).toBe(200);
  });

  it("uses only the hop the proxy appended, so a spoofed X-Forwarded-For can't dodge the limit", async () => {
    const app = createApp({ trustProxy: 1, limits: { generate: { limit: 1 } } });
    const spoof = (fake: string) => generate(app, { url: "example.com" }).set("X-Forwarded-For", `${fake}, 203.0.113.9`);
    expect((await spoof("198.51.100.1")).status).toBe(200);
    expect((await spoof("198.51.100.2")).status).toBe(429);
  });
});

describe("helpers", () => {
  it.each([
    ["example.com", "https://example.com"],
    ["  example.com  ", "https://example.com"],
    ["http://example.com", "http://example.com"],
    ["HTTPS://Example.com", "HTTPS://Example.com"],
    ["", ""],
    [undefined, ""],
  ])("normalizeUrl(%j) is %j", (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it.each([
    [undefined, false, false],
    ["", true, 1],
    ["3", true, 3],
    ["false", true, false],
    ["true", false, true],
    ["loopback, 10.0.0.0/8", false, ["loopback", "10.0.0.0/8"]],
  ])("parseTrustProxy(%j, onRender=%j) is %j", (value, onRender, expected) => {
    expect(parseTrustProxy(value, onRender)).toEqual(expected);
  });
});
