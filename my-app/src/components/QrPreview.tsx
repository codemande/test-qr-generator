import { useEffect, useRef } from "react";
import QRCodeStyling, { type Options } from "qr-code-styling";

// Renders a live SVG preview and redraws it whenever the options change
export default function QrPreview({ options, label }: { options: Options; label: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const qrRef = useRef<QRCodeStyling | null>(null);

  useEffect(() => {
    if (!qrRef.current) {
      qrRef.current = new QRCodeStyling(options);
      qrRef.current.append(containerRef.current ?? undefined);
    } else {
      qrRef.current.update(options);
    }
  }, [options]);

  return <div ref={containerRef} className="qr-canvas" role="img" aria-label={label} />;
}
