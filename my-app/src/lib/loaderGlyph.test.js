import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dataModules, GRID } from "./loaderGlyph.js";

describe("loader glyph", () => {
  it("is deterministic, so the boot SVG in index.html matches the component", () => {
    expect(dataModules()).toEqual(dataModules());
    expect(dataModules()).toHaveLength(112);
  });

  it("keeps data modules inside the grid and out of the finder patterns", () => {
    for (const { x, y, d } of dataModules()) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(GRID);
      expect((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)).toBe(false);
      expect(d).toBe(x + y);
    }
  });

  it("matches the static boot loader pasted into index.html", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    const boot = [...html.matchAll(/class="qr-loader-module" x="([\d.]+)" y="([\d.]+)"/g)].map((m) => [
      Math.round(Number(m[1]) - 0.08),
      Math.round(Number(m[2]) - 0.08),
    ]);
    expect(boot).toEqual(dataModules().map((m) => [m.x, m.y]));
  });
});
