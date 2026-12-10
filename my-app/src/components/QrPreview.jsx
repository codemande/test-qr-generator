import { useEffect, useRef } from "react";
import QRCodeStyling from "qr-code-styling";

// Renders a live SVG preview and redraws it whenever the options change
export default function QrPreview({ options, label }) {
  const containerRef = useRef(null);
  const qrRef = useRef(null);

  useEffect(() => {
    if (!qrRef.current) {
      qrRef.current = new QRCodeStyling(options);
      qrRef.current.append(containerRef.current);
    } else {
      qrRef.current.update(options);
    }
  }, [options]);

  return <div ref={containerRef} className="qr-canvas" role="img" aria-label={label} />;
}
