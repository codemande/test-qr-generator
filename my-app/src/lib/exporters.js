// Browser-only export helpers: print-ready PDF (jsPDF, loaded on demand) and Web Share.

// US and Canada print on Letter; everywhere else uses A4
const LETTER_REGIONS = new Set(["US", "CA", "MX", "PH", "CL", "CO", "VE", "GT", "PR"]);

export function defaultPaper(locale = typeof navigator !== "undefined" ? navigator.language : "") {
  const region = String(locale).split(/[-_]/)[1]?.toUpperCase();
  return LETTER_REGIONS.has(region) ? "letter" : "a4";
}

// Page geometry in millimetres: the QR is centered, a little above the middle,
// and capped at 120 mm so it stays a sensible print size on both papers.
export function pdfLayout(paper) {
  const page = paper === "letter" ? { width: 215.9, height: 279.4 } : { width: 210, height: 297 };
  const side = Math.min(120, page.width - 50);
  const x = (page.width - side) / 2;
  const y = (page.height - side) / 2 - 18;
  return { ...page, side, x, y, captionY: y + side + 14 };
}

// The PDF's built-in fonts only cover Latin-1, so other scripts are left off the caption
const isLatin1 = (text) => /^[\x20-\x7E\xA0-\xFF]*$/.test(text);

export function pdfCaption({ title, detail }) {
  return {
    title: isLatin1(title) ? title : "",
    detail: detail && isLatin1(detail) ? detail : "",
  };
}

/**
 * Build a PDF with the QR image centered on the page.
 * @param {Blob} png  High-resolution PNG of the QR code
 * @returns {Promise<Blob>}
 */
export async function buildQrPdf({ png, paper, title, detail, docTitle }) {
  const { jsPDF } = await import("jspdf");
  const layout = pdfLayout(paper);
  const doc = new jsPDF({ unit: "mm", format: paper, orientation: "portrait", compress: true });
  doc.setProperties({ title: docTitle, subject: "QR code", creator: "QR Studio" });

  const bytes = new Uint8Array(await png.arrayBuffer());
  doc.addImage(bytes, "PNG", layout.x, layout.y, layout.side, layout.side, undefined, "FAST");

  const caption = pdfCaption({ title, detail });
  let y = layout.captionY;
  if (caption.title) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(17, 24, 39);
    doc.text(caption.title, layout.width / 2, y, { align: "center" });
    y += 7;
  }
  if (caption.detail) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(75, 85, 99);
    const lines = doc.splitTextToSize(caption.detail, layout.side + 20).slice(0, 2);
    doc.text(lines, layout.width / 2, y, { align: "center" });
  }

  return doc.output("blob");
}

// Feature check with a throwaway file: canShare() must accept image files
export function canShareFiles() {
  if (typeof navigator === "undefined" || !navigator.share || !navigator.canShare) return false;
  try {
    const probe = new File([new Uint8Array(1)], "probe.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}
