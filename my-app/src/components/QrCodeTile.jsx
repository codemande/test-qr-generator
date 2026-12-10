import { useEffect, useMemo, useRef } from "react";
import QRCodeStyling from "qr-code-styling";
import { buildQrOptions } from "../lib/qr.js";

const TILE_SIZE = 120;

// Small rendering of one bulk code with the current design, logo included.
// Decorative: the file name next to it carries the meaning.
export default function QrCodeTile({ data, style }) {
  const ref = useRef(null);
  const options = useMemo(() => buildQrOptions({ data, style, size: TILE_SIZE }), [data, style]);

  useEffect(() => {
    const node = ref.current;
    new QRCodeStyling(options).append(node);
    return () => node.replaceChildren();
  }, [options]);

  return <span ref={ref} className="bulk-thumb" style={{ background: style.bg }} aria-hidden="true" />;
}
