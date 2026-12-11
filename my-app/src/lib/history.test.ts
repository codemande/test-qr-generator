import { describe, expect, it } from "vitest";
import {
  addEntry,
  createEntry,
  entryLabel,
  loadHistory,
  MAX_ENTRIES,
  removeEntry,
  saveHistory,
  SCHEMA_VERSION,
  STORAGE_KEY,
  sanitizeStyle,
  timeAgo,
  type CreateEntryInput,
  type HistoryEntry,
  type HistoryStorage,
} from "./history";
import { DEFAULT_STYLE } from "./qr";
import type { FieldValues, QrTypeId } from "./models";

// In-memory Storage with an optional byte quota, like the browser's
function memoryStorage({ quota = Infinity, failWith }: { quota?: number; failWith?: Error } = {}) {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failWith) throw failWith;
      if (v.length > quota) {
        const err = new Error("full");
        err.name = "QuotaExceededError";
        throw err;
      }
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  } satisfies HistoryStorage & { map: Map<string, string> };
}

const LOGO = "data:image/png;base64,AAAA";
let counter = 0;
const entry = (overrides: Partial<CreateEntryInput> = {}): HistoryEntry => {
  const created = createEntry({
    typeId: "url",
    values: { url: "example.com" },
    style: DEFAULT_STYLE,
    id: `id-${String(++counter)}`,
    now: 1_000,
    ...overrides,
  });
  if (!created) throw new Error("createEntry rejected the test entry");
  return created;
};

// The saved URL of a Link entry
const urlOf = (e: HistoryEntry | undefined): string | undefined => (e?.typeId === "url" ? e.values.url : undefined);

describe("createEntry", () => {
  it("never stores the logo image, only that one was used", () => {
    const e = entry({ style: { ...DEFAULT_STYLE, logo: LOGO } });
    expect(e.hasLogo).toBe(true);
    expect(JSON.stringify(e)).not.toContain("base64");
    expect(e.style).not.toHaveProperty("logo");
  });

  it("never stores a Wi-Fi password and records that it was left out", () => {
    const e = entry({
      typeId: "wifi",
      values: { ssid: "Office", encryption: "WPA", password: "hunter22", hidden: true },
    });
    expect(e.values).toEqual({ ssid: "Office", encryption: "WPA", password: "", hidden: true });
    expect(e.secretOmitted).toBe(true);
    expect(JSON.stringify(e)).not.toContain("hunter22");
  });

  it("does not flag an open network as missing a password", () => {
    const e = entry({ typeId: "wifi", values: { ssid: "Cafe", encryption: "nopass", password: "" } });
    expect(e.secretOmitted).toBe(false);
  });

  it("keeps only the type's own fields", () => {
    const e = entry({ values: { url: "a.com", extra: "x", url2: 5 } });
    expect(e.values).toEqual({ url: "a.com" });
  });

  it("rejects unknown types", () => {
    // Simulates an untyped caller (or stale data) passing an id that doesn't exist
    const typeId = "bitcoin" as QrTypeId;
    expect(createEntry({ typeId, values: {}, style: DEFAULT_STYLE })).toBeNull();
  });
});

describe("addEntry and removeEntry", () => {
  it("puts the newest first and moves an identical design to the top instead of duplicating it", () => {
    const a = entry({ values: { url: "a.com" } });
    const b = entry({ values: { url: "b.com" } });
    const again = entry({ values: { url: "a.com" }, now: 2_000 });
    const list = addEntry(addEntry(addEntry([], a), b), again);
    expect(list.map(urlOf)).toEqual(["a.com", "b.com"]);
    expect(list[0]?.savedAt).toBe(2_000);
  });

  it("treats a different style as a different code", () => {
    const a = entry();
    const b = entry({ style: { ...DEFAULT_STYLE, fg: "#7f1d1d" } });
    expect(addEntry(addEntry([], a), b)).toHaveLength(2);
  });

  it("keeps only the latest entries", () => {
    let list: HistoryEntry[] = [];
    for (let i = 0; i < MAX_ENTRIES + 5; i++) list = addEntry(list, entry({ values: { url: `s${String(i)}.com` } }));
    expect(list).toHaveLength(MAX_ENTRIES);
    expect(urlOf(list[0])).toBe(`s${String(MAX_ENTRIES + 4)}.com`);
  });

  it("removes by id", () => {
    const a = entry();
    const b = entry({ values: { url: "b.com" } });
    expect(removeEntry([a, b], a.id)).toEqual([b]);
  });
});

describe("saveHistory and loadHistory", () => {
  it("round-trips a versioned payload", () => {
    const storage = memoryStorage();
    const items = [entry(), entry({ values: { url: "b.com" } })];
    expect(saveHistory(storage, items)).toEqual({ ok: true, items });
    expect((JSON.parse(storage.map.get(STORAGE_KEY) ?? "") as { version: number }).version).toBe(SCHEMA_VERSION);
    expect(loadHistory(storage)).toEqual(items);
  });

  it("removes the key when the history is cleared", () => {
    const storage = memoryStorage();
    saveHistory(storage, [entry()]);
    saveHistory(storage, []);
    expect(storage.map.has(STORAGE_KEY)).toBe(false);
  });

  it("returns [] when storage is unavailable", () => {
    expect(loadHistory(null)).toEqual([]);
    expect(saveHistory(null, [entry()])).toMatchObject({ ok: false, reason: "unavailable" });
  });

  it("returns [] when reading throws (blocked storage)", () => {
    const blocked = (): never => {
      throw new Error("SecurityError");
    };
    const storage: HistoryStorage = { getItem: blocked, setItem: blocked, removeItem: blocked };
    expect(loadHistory(storage)).toEqual([]);
  });

  it.each([
    ["not JSON", "{oops"],
    ["a future schema", JSON.stringify({ version: SCHEMA_VERSION + 1, items: [] })],
    ["a missing items array", JSON.stringify({ version: SCHEMA_VERSION })],
    ["a bare array", JSON.stringify([1, 2])],
    ["null", "null"],
  ])("returns [] for %s", (_, raw) => {
    const storage = memoryStorage();
    storage.map.set(STORAGE_KEY, raw);
    expect(loadHistory(storage)).toEqual([]);
  });

  it("drops invalid entries and repairs bad values from tampered storage", () => {
    const storage = memoryStorage();
    const good = entry();
    storage.map.set(
      STORAGE_KEY,
      JSON.stringify({
        version: SCHEMA_VERSION,
        items: [
          null,
          { id: "x", typeId: "nope", values: {} },
          { id: "", typeId: "url", values: { url: "no-id.com" } },
          {
            id: "bad",
            typeId: "wifi",
            values: { ssid: 42, encryption: "WPA", password: "leaked", hidden: "yes" },
            style: { fg: "red", dotType: "<script>", margin: 999, logo: LOGO },
            hasLogo: "true",
          },
          good,
          { ...good }, // duplicate id
        ],
      })
    );
    const items = loadHistory(storage);
    expect(items.map((e) => e.id)).toEqual(["bad", good.id]);
    expect(items[0]?.values).toEqual({ ssid: "", encryption: "WPA", password: "", hidden: false });
    expect(items[0]?.style).toEqual(sanitizeStyle({}));
    expect(items[0]?.hasLogo).toBe(false);
  });

  it("drops the oldest entries until a full storage accepts the write", () => {
    const items = Array.from({ length: 8 }, (_, i) => entry({ values: { url: `site-${String(i)}.com` } }));
    const oneEntrySize = JSON.stringify({ version: SCHEMA_VERSION, items: items.slice(0, 2) }).length;
    const storage = memoryStorage({ quota: oneEntrySize });
    const result = saveHistory(storage, items);
    expect(result.ok).toBe(true);
    expect(result.items).toEqual(items.slice(0, 2));
    expect(loadHistory(storage)).toEqual(items.slice(0, 2));
  });

  it("reports a full storage when not even one entry fits, keeping the list in memory", () => {
    const storage = memoryStorage({ quota: 5 });
    const items = [entry(), entry({ values: { url: "b.com" } })];
    expect(saveHistory(storage, items)).toEqual({ ok: false, items, reason: "full" });
  });

  it("reports other write errors without throwing", () => {
    const storage = memoryStorage({ failWith: new Error("SecurityError") });
    expect(saveHistory(storage, [entry()])).toMatchObject({ ok: false, reason: "error" });
  });
});

describe("entryLabel", () => {
  it.each<[QrTypeId, FieldValues, string]>([
    ["url", { url: "https://example.com/menu/" }, "example.com/menu"],
    ["wifi", { ssid: "Office Guest", password: "secret123" }, "Office Guest"],
    ["contact", { firstName: "Ada", lastName: "Lovelace" }, "Ada Lovelace"],
    ["contact", { organization: "Acme" }, "Acme"],
    ["email", { to: "hi@example.com" }, "hi@example.com"],
    ["phone", { phone: "+1 555" }, "+1 555"],
  ])("labels %s codes", (typeId, values, label) => {
    expect(entryLabel(entry({ typeId, values }))).toBe(label);
  });

  it("shortens long text to one line", () => {
    const label = entryLabel(entry({ typeId: "text", values: { text: `line one\n${"x".repeat(100)}` } }));
    expect(label.length).toBeLessThanOrEqual(60);
    expect(label).toMatch(/^line one x+…$/);
  });
});

describe("timeAgo", () => {
  const now = Date.UTC(2026, 0, 10, 12);
  it("formats recent times", () => {
    expect(timeAgo(now - 10_000, now, "en")).toBe("just now");
    expect(timeAgo(now - 5 * 60_000, now, "en")).toBe("5 min. ago");
    expect(timeAgo(now - 24 * 3600_000, now, "en")).toBe("yesterday");
  });
});
