// Option catalog and helpers for qr-code-styling.
// Every color here is a single flat hex value: gradients are intentionally unsupported.

import { toQrByteString } from "./payloads.js";

export const PREVIEW_SIZE = 320;

export const DOT_STYLES = [
  { value: "square", label: "Square" },
  { value: "rounded", label: "Rounded" },
  { value: "extra-rounded", label: "Soft" },
  { value: "dots", label: "Dots" },
  { value: "classy", label: "Classy" },
  { value: "classy-rounded", label: "Leaf" },
];

export const CORNER_FRAME_STYLES = [
  { value: "square", label: "Square" },
  { value: "extra-rounded", label: "Rounded" },
  { value: "dot", label: "Circle" },
];

export const CORNER_CENTER_STYLES = [
  { value: "square", label: "Square" },
  { value: "dot", label: "Dot" },
];

export const EC_LEVELS = [
  { value: "L", label: "Low (7%)" },
  { value: "M", label: "Medium (15%)" },
  { value: "Q", label: "Quartile (25%)" },
  { value: "H", label: "High (30%)" },
];

export const EXPORT_SIZES = [512, 1024, 2048];

export const COLOR_PRESETS = [
  { name: "Ink", fg: "#111827", bg: "#ffffff" },
  { name: "Navy", fg: "#0b2545", bg: "#ffffff" },
  { name: "Forest", fg: "#14532d", bg: "#ffffff" },
  { name: "Oxblood", fg: "#7f1d1d", bg: "#ffffff" },
  { name: "Cobalt", fg: "#1d4ed8", bg: "#f8fafc" },
  { name: "Espresso", fg: "#3b2a20", bg: "#fbf7f0" },
];

export const DEFAULT_STYLE = {
  dotType: "rounded",
  cornerFrameType: "extra-rounded",
  cornerCenterType: "dot",
  fg: "#111827",
  bg: "#ffffff",
  ecLevel: "M",
  margin: 16,
  logo: "",
  logoSize: 0.3,
  logoClearBackground: true,
};

// Placeholder shown until the visitor enters a valid URL
export const PLACEHOLDER_DATA = "https://example.com";

// Build qr-code-styling options. Sizes are expressed relative to the
// on-screen preview and scaled up for high-resolution exports.
export function buildQrOptions({ data, style, size = PREVIEW_SIZE, type = "svg" }) {
  const scale = size / PREVIEW_SIZE;
  const hasLogo = Boolean(style.logo);
  return {
    width: size,
    height: size,
    type,
    // UTF-8 bytes, so accents and emoji in text, Wi-Fi names and contacts scan correctly
    data: toQrByteString(data),
    margin: Math.round(style.margin * scale),
    // A centered logo hides modules, so the strongest error correction is required
    qrOptions: { errorCorrectionLevel: hasLogo ? "H" : style.ecLevel },
    dotsOptions: { type: style.dotType, color: style.fg },
    cornersSquareOptions: { type: style.cornerFrameType, color: style.fg },
    cornersDotOptions: { type: style.cornerCenterType, color: style.fg },
    backgroundOptions: { color: style.bg },
    // "" (not undefined) so update() really removes a previous logo
    image: style.logo || "",
    imageOptions: {
      hideBackgroundDots: style.logoClearBackground,
      imageSize: style.logoSize,
      margin: Math.round(4 * scale),
      crossOrigin: "anonymous",
    },
  };
}
