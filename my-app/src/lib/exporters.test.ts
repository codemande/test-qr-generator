import { describe, expect, it } from "vitest";
import { defaultPaper, pdfCaption, pdfLayout, type Paper } from "./exporters";

describe("defaultPaper", () => {
  it("uses Letter for US and Canadian locales", () => {
    expect(defaultPaper("en-US")).toBe("letter");
    expect(defaultPaper("fr-CA")).toBe("letter");
  });

  it("uses A4 elsewhere and when the region is unknown", () => {
    expect(defaultPaper("en-GB")).toBe("a4");
    expect(defaultPaper("de")).toBe("a4");
    expect(defaultPaper("")).toBe("a4");
  });
});

describe("pdfLayout", () => {
  it.each<Paper>(["a4", "letter"])("centers a 120 mm QR horizontally on %s", (paper) => {
    const l = pdfLayout(paper);
    expect(l.side).toBe(120);
    expect(l.x * 2 + l.side).toBeCloseTo(l.width);
    expect(l.y).toBeGreaterThan(20);
    expect(l.captionY).toBeLessThan(l.height - 20);
  });
});

describe("pdfCaption", () => {
  it("keeps Latin-1 text", () => {
    expect(pdfCaption({ title: "Link QR code", detail: "https://café.example" })).toEqual({
      title: "Link QR code",
      detail: "https://café.example",
    });
  });

  it("drops text the built-in PDF fonts cannot draw", () => {
    expect(pdfCaption({ title: "Wi-Fi QR code", detail: "Network: 東京 📶" }).detail).toBe("");
  });
});
