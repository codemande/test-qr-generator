import { describe, expect, it, vi } from "vitest";
import { wakeServer } from "./warmup.js";

const ok = { ok: true };
const noSleep = () => Promise.resolve();

describe("wakeServer", () => {
  it("stops at the first healthy answer", async () => {
    const fetchImpl = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue(ok);
    const status = await wakeServer({ apiUrl: "https://api.test", fetchImpl, sleep: noSleep });
    expect(status).toBe("ready");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][0]).toBe("https://api.test/health");
  });

  it("gives up quietly after the last attempt", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false });
    const sleep = vi.fn(noSleep);
    const status = await wakeServer({ apiUrl: "x", fetchImpl, sleep, attempts: 4, backoff: [1, 2, 3] });
    expect(status).toBe("offline");
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([1, 2, 3]);
  });

  it("sends nothing once aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = vi.fn();
    const status = await wakeServer({ apiUrl: "x", fetchImpl, signal: controller.signal });
    expect(status).toBe("aborted");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("aborts an in-flight request when the page unmounts", async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn(
      (_url, { signal }) =>
        new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))))
    );
    const pending = wakeServer({ apiUrl: "x", fetchImpl, signal: controller.signal, sleep: noSleep });
    controller.abort();
    expect(await pending).toBe("aborted");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
