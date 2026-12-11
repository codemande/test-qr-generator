import { useEffect, useMemo, useRef } from "react";
import QRCodeStyling from "qr-code-styling";
import { buildQrOptions } from "../lib/qr";
import type { QrStyle } from "../lib/models";

const TILE_SIZE = 120;

// Small rendering of one bulk code with the current design, logo included.
// Decorative: the file name next to it carries the meaning.
export default function QrCodeTile({ data, style }: { data: string; style: QrStyle }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const options = useMemo(() => buildQrOptions({ data, style, size: TILE_SIZE }), [data, style]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    new QRCodeStyling(options).append(node);
    return () => {
      node.replaceChildren();
    };
  }, [options]);

  return <span ref={ref} className="bulk-thumb" style={{ background: style.bg }} aria-hidden="true" />;
}
