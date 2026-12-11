// Geometry for the QR Studio loading mark: a 21 x 21 module grid (the size of a
// version 1 QR code) with the three finder patterns and a fixed scatter of data
// modules. Deterministic, so the mark looks the same on every render and can be
// pasted as static SVG into index.html for the pre-JavaScript boot loader.

export const GRID = 21;

// Top-left corner of each 7 x 7 finder pattern
export const FINDERS: readonly (readonly [x: number, y: number])[] = [
  [0, 0],
  [14, 0],
  [0, 14],
];

// Small seeded PRNG (mulberry32), so the scatter never changes between builds
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Finder patterns plus their one-module separators are kept clear
const inFinderZone = (x: number, y: number): boolean => (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);

/**
 * Data modules as { x, y, d }, where d is the diagonal step (x + y) used to
 * stagger the assembly animation from the top-left corner outwards.
 */
export interface LoaderModule {
  x: number;
  y: number;
  /** Diagonal step, x + y */
  d: number;
}

export function dataModules({ seed = 20261210, density = 0.42 }: { seed?: number; density?: number } = {}): LoaderModule[] {
  const rand = prng(seed);
  const modules: LoaderModule[] = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (inFinderZone(x, y)) continue;
      if (rand() < density) modules.push({ x, y, d: x + y });
    }
  }
  return modules;
}
