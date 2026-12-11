// Find and read QR codes in camera frames and images, entirely in the browser.
// Uses the native BarcodeDetector where it reads QR codes (Chrome on Android and
// macOS, Safari 17+ behind no flag on some devices) and falls back to jsQR, which
// is only downloaded when it is first needed.

import type jsQRFunction from "jsqr";

type JsQr = typeof jsQRFunction;
type InversionAttempts = "dontInvert" | "onlyInvert" | "attemptBoth" | "invertFirst";

// The Barcode Detection API is not in TypeScript's DOM types yet
interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorInstance {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>;
}
interface BarcodeDetectorConstructor {
  new (options: { formats: string[] }): BarcodeDetectorInstance;
  getSupportedFormats(): Promise<string[]>;
}

/** Anything a code can be read from: a live video, a decoded bitmap or an <img>. */
export type ScanSource = HTMLVideoElement | ImageBitmap | HTMLImageElement;

export type DecodeEngine = "native" | "jsqr";

export interface FrameDecoder {
  engine: DecodeEngine;
  /** The text of a code in the current frame, or null */
  decode(video: HTMLVideoElement): Promise<string | null>;
}

let jsQrPromise: Promise<JsQr> | null = null;
export const loadJsQr = (): Promise<JsQr> => {
  jsQrPromise ??= import("jsqr").then((m) => m.default);
  // A failed download (offline) should be retried next time
  jsQrPromise.catch(() => {
    jsQrPromise = null;
  });
  return jsQrPromise;
};

let nativePromise: Promise<BarcodeDetectorInstance | null> | null = null;
// Resolves to a BarcodeDetector for QR codes, or null where there is none
export function getNativeDetector(): Promise<BarcodeDetectorInstance | null> {
  nativePromise ??= (async () => {
    const Detector = (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector as
      | BarcodeDetectorConstructor
      | undefined;
    if (typeof Detector !== "function") return null;
    try {
      const formats = await Detector.getSupportedFormats();
      return formats.includes("qr_code") ? new Detector({ formats: ["qr_code"] }) : null;
    } catch {
      return null;
    }
  })();
  return nativePromise;
}

// Shared scratch canvas for jsQR, which needs raw pixels
let scratch: HTMLCanvasElement | null = null;
function pixelsOf(source: ScanSource, width: number, height: number, maxSide: number): ImageData {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  scratch ??= document.createElement("canvas");
  scratch.width = w;
  scratch.height = h;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D is not available.");
  // White first, so transparent PNGs read as dark-on-light
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

const sizeOf = (source: ScanSource): { width: number; height: number } => {
  if (source instanceof HTMLVideoElement) {
    return { width: source.videoWidth || source.width, height: source.videoHeight || source.height };
  }
  if (source instanceof HTMLImageElement) {
    return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height };
  }
  return { width: source.width, height: source.height };
};

async function detectNative(detector: BarcodeDetectorInstance | null, source: ScanSource): Promise<string | null> {
  if (!detector) return null;
  try {
    const codes = await detector.detect(source);
    const hit = codes.find((c) => typeof c.rawValue === "string" && c.rawValue !== "");
    return hit ? hit.rawValue : null;
  } catch {
    return null;
  }
}

function detectJsQr(
  jsQR: JsQr,
  source: ScanSource,
  width: number,
  height: number,
  maxSide: number,
  inversionAttempts: InversionAttempts
): string | null {
  const image = pixelsOf(source, width, height, maxSide);
  const code = jsQR(image.data, image.width, image.height, { inversionAttempts });
  return code && code.data !== "" ? code.data : null;
}

// For the live camera: returns async (video) => text | null, tuned for speed
export async function createFrameDecoder(): Promise<FrameDecoder> {
  const native = await getNativeDetector();
  const jsQR = native ? null : await loadJsQr();
  let tick = 0;
  return {
    engine: native ? "native" : "jsqr",
    async decode(video) {
      const { width, height } = sizeOf(video);
      if (!width || !height) return null;
      tick += 1;
      if (native) return detectNative(native, video);
      if (!jsQR) return null;
      // Light-on-dark codes are rarer: only look for them on every third frame
      return detectJsQr(jsQR, video, width, height, 720, tick % 3 === 0 ? "attemptBoth" : "dontInvert");
    },
  };
}

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

export type ImageDecodeErrorCode = "empty" | "type" | "size" | "unreadable";

/** An image that can't be read. `message` is fit to show to the visitor. */
export class ImageDecodeError extends Error {
  readonly code: ImageDecodeErrorCode;

  constructor(code: ImageDecodeErrorCode, message: string) {
    super(message);
    this.name = "ImageDecodeError";
    this.code = code;
  }
}

async function loadImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to an <img>, which some browsers decode more formats with
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// For an uploaded, dropped or pasted image: thorough, tries several sizes.
// Resolves to the decoded text or null when no code is found.
export async function decodeImageFile(file: File | null | undefined): Promise<string | null> {
  if (!file) throw new ImageDecodeError("empty", "No file was selected.");
  if (file.type && !file.type.startsWith("image/")) {
    throw new ImageDecodeError("type", "That file isn't an image. Choose a PNG, JPG, WebP or GIF.");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new ImageDecodeError("size", "That image is larger than 20 MB. Try a smaller photo or a screenshot.");
  }

  let image: ImageBitmap | HTMLImageElement;
  try {
    image = await loadImage(file);
  } catch {
    throw new ImageDecodeError("unreadable", "Your browser can't open this image. Try a PNG or JPG instead.");
  }

  try {
    const native = await detectNative(await getNativeDetector(), image);
    if (native) return native;

    const jsQR = await loadJsQr();
    const { width, height } = sizeOf(image);
    const longest = Math.max(width, height);
    // Big photos read best scaled down; tiny codes need the full size
    const sides = [...new Set([Math.min(longest, 1600), 1000, 600].filter((s) => s <= longest))];
    if (!sides.length) sides.push(longest);
    for (const side of sides) {
      const text = detectJsQr(jsQR, image, width, height, side, "attemptBoth");
      if (text) return text;
    }
    return null;
  } finally {
    if ("close" in image) image.close();
  }
}
