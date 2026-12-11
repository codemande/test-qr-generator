export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

// Accept "#abc", "abc", "#aabbcc" or "aabbcc"; return "#aabbcc" or null
export function parseHex(input: string): string | null {
  let v = input.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(v)) v = v.replace(/./g, (c) => c + c);
  return /^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null;
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

// Scanners need strong contrast, and some apps cannot read light-on-dark codes
export function scanWarning(fg: string, bg: string): string {
  if (!HEX_COLOR.test(fg) || !HEX_COLOR.test(bg)) return "";
  const ratio = contrastRatio(fg, bg);
  if (ratio < 3) {
    return `Low contrast (${ratio.toFixed(1)}:1). Many scanners will fail; aim for 4:1 or higher.`;
  }
  if (luminance(fg) > luminance(bg)) {
    return "Light dots on a dark background are not supported by some scanner apps.";
  }
  return "";
}
