import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  buildBulkJobs,
  buildManifest,
  buildZip,
  columnLabels,
  createNameDeduper,
  csvCell,
  decodeCsvBytes,
  detectColumns,
  detectHeader,
  MAX_BULK_ROWS,
  parseCsv,
  SAMPLE_CSV,
  sanitizeFileName,
  suggestType,
  zipFileName,
  type BulkJob,
  type BulkTypeId,
  type CsvRow,
} from "./bulk";

const enc = (text: string): Uint8Array => new TextEncoder().encode(text);

describe("decodeCsvBytes", () => {
  it("reads UTF-8 and drops the BOM", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...enc("url\nhttps://café.example")]);
    expect(decodeCsvBytes(bytes.buffer)).toBe("url\nhttps://café.example");
  });

  it("falls back to Windows-1252 for legacy Excel files", () => {
    const bytes = new Uint8Array([0x63, 0x61, 0x66, 0xe9]); // "café" in Windows-1252
    expect(decodeCsvBytes(bytes.buffer)).toBe("café");
  });

  it("reads UTF-16 LE with a BOM", () => {
    const bytes = new Uint8Array([0xff, 0xfe, 0x61, 0x00, 0x2c, 0x00, 0x62, 0x00]);
    expect(decodeCsvBytes(bytes.buffer)).toBe("a,b");
  });
});

describe("parseCsv", () => {
  it("handles quoted fields with commas, quotes and line breaks", async () => {
    const text = 'content,name\r\n"a, b",one\r\n"say ""hi""",two\r\n"line 1\nline 2",three\r\n';
    const { rows, columnCount } = await parseCsv(text);
    expect(columnCount).toBe(2);
    expect(rows.map((r) => r.cells[0])).toEqual(["content", "a, b", 'say "hi"', "line 1\nline 2"]);
  });

  it("skips blank lines but keeps spreadsheet row numbers", async () => {
    const { rows } = await parseCsv("url\n\nexample.com\n , \nexample.org");
    expect(rows.map((r) => r.line)).toEqual([1, 3, 5]);
  });

  it("strips a BOM left in the text", async () => {
    const { rows } = await parseCsv("\uFEFFurl\nexample.com");
    expect(rows[0]?.cells[0]).toBe("url");
  });

  it("detects semicolon and tab delimiters", async () => {
    const semi = await parseCsv("url;name\nexample.com;home\nexample.org;org");
    expect(semi.delimiterName).toBe("Semicolon");
    expect(semi.rows[1]?.cells).toEqual(["example.com", "home"]);
    const tab = await parseCsv("url\tname\nexample.com\thome\nexample.org\torg");
    expect(tab.delimiterName).toBe("Tab");
  });

  it("accepts a single column without warnings", async () => {
    const result = await parseCsv("example.com\nexample.org");
    expect(result.columnCount).toBe(1);
    expect(result.warnings).toEqual([]);
  });

  it("parses the sample template", async () => {
    const { rows } = await parseCsv(SAMPLE_CSV);
    expect(rows).toHaveLength(6);
    expect(rows[4]?.cells[0]).toBe("https://example.com/search?q=qr,codes");
  });
});

const rowsOf = (...lines: string[][]): CsvRow[] => lines.map((cells, i) => ({ line: i + 1, cells }));

describe("detectHeader", () => {
  it("recognises common column names", () => {
    expect(detectHeader(rowsOf(["URL", "File name"], ["example.com", "a"]))).toBe(true);
    expect(detectHeader(rowsOf(["Email"], ["a@b.co"]))).toBe(true);
  });

  it("treats a first row of data as data", () => {
    expect(detectHeader(rowsOf(["https://example.com"], ["example.org"]))).toBe(false);
    expect(detectHeader(rowsOf(["hello"], ["world"]))).toBe(false);
  });

  it("spots unknown labels above link data", () => {
    expect(detectHeader(rowsOf(["Destination", "Poster"], ["example.com", "p1"]))).toBe(true);
  });
});

describe("detectColumns", () => {
  it("maps content and name columns by header", () => {
    const rows = rowsOf(["id", "Website", "Notes"], ["7", "example.com", "x"]);
    expect(detectColumns(rows, 3, true)).toEqual({ contentColumn: 1, nameColumn: 0, typeId: "url" });
  });

  it("finds the link column by its values when there is no header", () => {
    const rows = rowsOf(["Poster A", "example.com/a"], ["Poster B", "example.com/b"]);
    expect(detectColumns(rows, 2, false)).toEqual({ contentColumn: 1, nameColumn: -1, typeId: "url" });
  });

  it("suggests a type from the values", () => {
    expect(suggestType(["a@example.com", "b@example.org"])).toBe("email");
    expect(suggestType(["+1 555 123 4567", "+44 20 7946 0958"])).toBe("phone");
    expect(suggestType(["+1 555 123 4567"], "SMS")).toBe("sms");
    expect(suggestType(["Table 4", "Table 5"])).toBe("text");
  });

  it("labels columns with letters and header names", () => {
    expect(columnLabels(rowsOf(["url", ""]), 3, true)).toEqual([
      "url (column A)",
      "Column B",
      "Column C",
    ]);
  });
});

describe("file names", () => {
  it("removes unsafe characters and paths", () => {
    expect(sanitizeFileName('../secret/ a:b*c?"<>|')).toBe("secret-a-b-c");
    expect(sanitizeFileName("Menu Card.png")).toBe("Menu-Card");
    expect(sanitizeFileName("  ...  ")).toBe("qr-code");
    expect(sanitizeFileName("", "fallback")).toBe("fallback");
  });

  it("keeps non-Latin letters and caps the length", () => {
    expect(sanitizeFileName("Café 東京")).toBe("Café-東京");
    expect(sanitizeFileName("a".repeat(200))).toHaveLength(80);
  });

  it("avoids Windows device names", () => {
    expect(sanitizeFileName("CON")).toBe("_CON");
    expect(sanitizeFileName("lpt1")).toBe("_lpt1");
  });

  it("de-duplicates case-insensitively", () => {
    const unique = createNameDeduper();
    expect(["menu", "Menu", "menu", "menu-2"].map(unique)).toEqual(["menu", "Menu-2", "menu-3", "menu-2-2"]);
  });

  it("dates the ZIP name", () => {
    expect(zipFileName(new Date(2026, 0, 5))).toBe("qr-codes-2026-01-05.zip");
  });
});

describe("buildBulkJobs", () => {
  const rows = rowsOf(
    ["url", "name"],
    ["example.com", "Home"],
    ["not a url", "bad"],
    ["", "empty"],
    ["https://example.com/a", "home"],
    ["example.org", ""]
  );

  it("validates rows, skips bad ones and names files", () => {
    const result = buildBulkJobs({ rows, hasHeader: true, contentColumn: 0, nameColumn: 1, typeId: "url" });
    expect(result.dataRows).toBe(5);
    expect(result.jobs.map((j) => [j.line, j.data, j.fileName])).toEqual([
      [2, "https://example.com", "Home"],
      [5, "https://example.com/a", "home-2"],
      [6, "https://example.org", "qr-example.org"],
    ]);
    expect(result.errors.map((e) => e.line)).toEqual([3, 4]);
    expect(result.errors[1]?.message).toMatch(/empty/);
  });

  it("names files automatically without a name column", () => {
    const { jobs } = buildBulkJobs({
      rows: rowsOf(["Table 1"], ["Table 1"], ["Café"]),
      hasHeader: false,
      contentColumn: 0,
      typeId: "text",
    });
    expect(jobs.map((j) => j.fileName)).toEqual(["qr-text-table-1", "qr-text-table-1-2", "qr-text-cafe"]);
  });

  it("uses the existing builders for each type", () => {
    const build = (typeId: BulkTypeId, value: string) =>
      buildBulkJobs({ rows: rowsOf([value]), hasHeader: false, contentColumn: 0, typeId }).jobs[0]?.data;
    expect(build("email", "a@example.com")).toBe("mailto:a@example.com");
    expect(build("phone", "+1 (555) 123-4567")).toBe("tel:+15551234567");
    expect(build("sms", "+1 555 123 4567")).toBe("SMSTO:+15551234567");
    expect(build("email", "nope")).toBeUndefined();
  });

  it("rejects content that is too long for the error-correction level", () => {
    const long = "x".repeat(1500);
    const withLogo = buildBulkJobs({ rows: rowsOf([long]), hasHeader: false, contentColumn: 0, typeId: "text", hasLogo: true });
    expect(withLogo.errors[0]?.message).toMatch(/1500 of 1273 bytes/);
    const low = buildBulkJobs({ rows: rowsOf([long]), hasHeader: false, contentColumn: 0, typeId: "text", ecLevel: "L" });
    expect(low.jobs).toHaveLength(1);
  });

  it("caps the number of rows", () => {
    const many = rowsOf(...Array.from({ length: MAX_BULK_ROWS + 25 }, (_, i) => [`example.com/${String(i)}`]));
    const result = buildBulkJobs({ rows: many, hasHeader: false, contentColumn: 0, typeId: "url" });
    expect(result.jobs).toHaveLength(MAX_BULK_ROWS);
    expect(result.skipped).toBe(25);
  });
});

describe("manifest and ZIP", () => {
  it("escapes CSV cells and neutralises formulas", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+15551234567")).toBe("'+15551234567");
    const manifest = buildManifest([{ fileName: "a", line: 2, data: "https://a.co", content: "a.co" }], "png", "Link");
    expect(manifest).toBe("\uFEFFfile,source_row,type,encoded_content\r\na.png,2,Link,https://a.co\r\n");
  });

  it("zips every rendered file with progress", async () => {
    const jobs: BulkJob[] = [
      { fileName: "one", data: "1", line: 1, content: "1" },
      { fileName: "two", data: "2", line: 2, content: "2" },
    ];
    const progress: string[] = [];
    const out = await buildZip({
      jobs,
      extension: "svg",
      manifest: "index",
      render: (job) => Promise.resolve(enc(`<svg>${job.data}</svg>`)),
      onProgress: (done, total) => {
        progress.push(`${String(done)}/${String(total)}`);
      },
    });
    const zip = await JSZip.loadAsync(out instanceof Blob ? await out.arrayBuffer() : out);
    expect(Object.keys(zip.files).sort()).toEqual(["index.csv", "one.svg", "two.svg"]);
    expect(await zip.file("two.svg")?.async("string")).toBe("<svg>2</svg>");
    expect(progress).toEqual(["1/2", "2/2"]);
  });

  it("stops when cancelled", async () => {
    const controller = new AbortController();
    const jobs: BulkJob[] = Array.from({ length: 5 }, (_, i) => ({
      fileName: `f${String(i)}`,
      data: String(i),
      line: i,
      content: String(i),
    }));
    let rendered = 0;
    const promise = buildZip({
      jobs,
      extension: "png",
      signal: controller.signal,
      render: () => {
        rendered += 1;
        if (rendered === 2) controller.abort();
        return Promise.resolve(enc("x"));
      },
    });
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(rendered).toBe(2);
  });
});
