import { useEffect, useMemo, useRef } from "react";
import QRCodeStyling from "qr-code-styling";
import { QR_TYPE_MAP } from "../lib/qrTypes.js";
import { buildQrOptions, PLACEHOLDER_DATA } from "../lib/qr.js";

const THUMB_SIZE = 96;

// What a saved entry encodes. A Wi-Fi entry has no password, so this is only
// a look-alike of the original, which is fine for a decorative thumbnail.
function thumbData(entry) {
  const type = QR_TYPE_MAP[entry.typeId];
  try {
    return type.build({ ...type.defaults, ...entry.values }) || PLACEHOLDER_DATA;
  } catch {
    return PLACEHOLDER_DATA;
  }
}

// Small decorative preview of a saved design (no logo: logos are not stored)
export default function QrThumb({ entry }) {
  const ref = useRef(null);
  const options = useMemo(
    () => buildQrOptions({ data: thumbData(entry), style: { ...entry.style, logo: "" }, size: THUMB_SIZE }),
    [entry]
  );

  useEffect(() => {
    const node = ref.current;
    new QRCodeStyling(options).append(node);
    return () => node.replaceChildren();
  }, [options]);

  return <span ref={ref} className="history-thumb" style={{ background: entry.style.bg }} aria-hidden="true" />;
}
