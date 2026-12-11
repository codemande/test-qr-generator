import { useEffect, useMemo, useRef } from "react";
import QRCodeStyling from "qr-code-styling";
import { qrTypeView } from "../lib/qrTypes";
import type { HistoryEntry } from "../lib/history";
import { buildQrOptions, PLACEHOLDER_DATA } from "../lib/qr";

const THUMB_SIZE = 96;

// What a saved entry encodes. A Wi-Fi entry has no password, so this is only
// a look-alike of the original, which is fine for a decorative thumbnail.
function thumbData(entry: HistoryEntry): string {
  const type = qrTypeView(entry.typeId);
  try {
    return type.build({ ...type.defaults, ...entry.values }) || PLACEHOLDER_DATA;
  } catch {
    return PLACEHOLDER_DATA;
  }
}

// Small decorative preview of a saved design (no logo: logos are not stored)
export default function QrThumb({ entry }: { entry: HistoryEntry }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const options = useMemo(
    () => buildQrOptions({ data: thumbData(entry), style: { ...entry.style, logo: "" }, size: THUMB_SIZE }),
    [entry]
  );

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    new QRCodeStyling(options).append(node);
    return () => {
      node.replaceChildren();
    };
  }, [options]);

  return <span ref={ref} className="history-thumb" style={{ background: entry.style.bg }} aria-hidden="true" />;
}
