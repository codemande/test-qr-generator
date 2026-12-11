import { dataModules, FINDERS, GRID } from "../lib/loaderGlyph";

// CSS custom properties the loader animation reads from inline styles (loader.css)
declare module "react" {
  interface CSSProperties {
    /** Finder index, staggers the lock-on */
    "--i"?: number;
    /** Diagonal step of a module, staggers the assembly */
    "--d"?: number;
  }
}

const MODULES = dataModules();

/**
 * The animated QR mark on its own. The three finder patterns stay put while their
 * centers "lock on" in turn and the data modules assemble corner to corner, hold,
 * then clear. Flat solid fills only; colors follow the theme through CSS variables.
 * With prefers-reduced-motion it shows the finished code, still.
 *
 * size "sm" drops the data modules so it stays legible at 16 px.
 */
export function QrLoaderMark({ size = "lg" }: { size?: "sm" | "lg" }) {
  const small = size === "sm";
  return (
    <svg
      className={`qr-loader-mark is-${size}`}
      viewBox={`-0.5 -0.5 ${GRID + 1} ${GRID + 1}`}
      aria-hidden="true"
      focusable="false"
    >
      {FINDERS.map((f, i) => (
        <g key={i} className="qr-loader-finder" style={{ "--i": i }}>
          <rect className="qr-loader-ring" x={f[0] + 0.5} y={f[1] + 0.5} width="6" height="6" rx="1.8" />
          <rect className="qr-loader-eye" x={f[0] + 2} y={f[1] + 2} width="3" height="3" rx="1" />
        </g>
      ))}
      {!small &&
        MODULES.map((m) => (
          <rect
            key={`${m.x}-${m.y}`}
            className="qr-loader-module"
            x={m.x + 0.08}
            y={m.y + 0.08}
            width="0.84"
            height="0.84"
            rx="0.22"
            style={{ "--d": m.d }}
          />
        ))}
    </svg>
  );
}

/**
 * Centered loading indicator: the animated mark with a short status message.
 * Pass `live` when the loader itself should be the polite live region; leave it
 * off when it renders inside a region that already exists (more reliable for
 * screen readers, which may ignore a live region that appears with its text).
 */
interface QrLoaderProps {
  label: string;
  detail?: string;
  /** Make the loader its own polite live region */
  live?: boolean;
  className?: string;
}

export default function QrLoader({ label, detail, live = false, className = "" }: QrLoaderProps) {
  return (
    <div
      className={`qr-loader ${className}`.trim()}
      role={live ? "status" : undefined}
      aria-live={live ? "polite" : undefined}
    >
      <QrLoaderMark />
      <p className="qr-loader-label">{label}</p>
      {detail && <p className="qr-loader-detail">{detail}</p>}
    </div>
  );
}
