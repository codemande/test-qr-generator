// Small decorative icons. All are aria-hidden: the surrounding control carries the label.

import type { ReactNode, SVGProps } from "react";
import type { TypeIconKind } from "../lib/models";

const iconProps: SVGProps<SVGSVGElement> = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: "false",
};

export function SunIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export function MoonIcon() {
  return (
    <svg {...iconProps}>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
    </svg>
  );
}

export function DownloadIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  );
}

export function CopyIcon() {
  return (
    <svg {...iconProps}>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </svg>
  );
}

export function FileIcon() {
  return (
    <svg {...iconProps}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
  );
}

export function ShareIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 15V4M8 8l4-4 4 4" />
      <path d="M8 11H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-2" />
    </svg>
  );
}

export function UploadIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 16V5M7 10l5-5 5 5M5 20h14" />
    </svg>
  );
}

export function LinkIcon() {
  return (
    <svg {...iconProps}>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  );
}

export function ServerIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="4" width="18" height="7" rx="1.5" />
      <rect x="3" y="13" width="18" height="7" rx="1.5" />
      <path d="M7 7.5h.01M7 16.5h.01" />
    </svg>
  );
}

export function AlertIcon() {
  return (
    <svg {...iconProps} width={16} height={16}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5h.01" />
    </svg>
  );
}

export function ResetIcon() {
  return (
    <svg {...iconProps} width={16} height={16}>
      <path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5" />
      <path d="M4 4v4.5h4.5" />
    </svg>
  );
}

// Filled glyphs that preview each module / corner style
export function ShapeIcon({ kind }: { kind: string }) {
  const cells: readonly (readonly [number, number])[] = [
    [2, 2],
    [13, 2],
    [2, 13],
    [13, 13],
  ];
  const s = 9;
  const solid: SVGProps<SVGSVGElement> = {
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    "aria-hidden": true,
    focusable: "false",
  };

  switch (kind) {
    case "frame-square":
      return (
        <svg {...solid}>
          <rect x="3.5" y="3.5" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="3" />
        </svg>
      );
    case "frame-extra-rounded":
      return (
        <svg {...solid}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="6" fill="none" stroke="currentColor" strokeWidth="3" />
        </svg>
      );
    case "frame-dot":
      return (
        <svg {...solid}>
          <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="3" />
        </svg>
      );
    case "center-square":
      return (
        <svg {...solid}>
          <rect x="6" y="6" width="12" height="12" fill="currentColor" />
        </svg>
      );
    case "center-dot":
      return (
        <svg {...solid}>
          <circle cx="12" cy="12" r="6.5" fill="currentColor" />
        </svg>
      );
    default:
      break;
  }

  return (
    <svg {...solid}>
      {cells.map(([x, y]) => {
        const key = `${x}-${y}`;
        switch (kind) {
          case "dots":
            return <circle key={key} cx={x + s / 2} cy={y + s / 2} r={s / 2} fill="currentColor" />;
          case "rounded":
            return <rect key={key} x={x} y={y} width={s} height={s} rx="2.5" fill="currentColor" />;
          case "extra-rounded":
            return <rect key={key} x={x} y={y} width={s} height={s} rx="3.8" fill="currentColor" />;
          case "classy":
            return (
              <path
                key={key}
                d={`M${x + 4} ${y}H${x + s}V${y + s}H${x}V${y + 4}A4 4 0 0 1 ${x + 4} ${y}Z`}
                fill="currentColor"
              />
            );
          case "classy-rounded":
            return (
              <path
                key={key}
                d={`M${x + 4.5} ${y}H${x + s}V${y + 4.5}A4.5 4.5 0 0 1 ${x + 4.5} ${y + s}H${x}V${y + 4.5}A4.5 4.5 0 0 1 ${x + 4.5} ${y}Z`}
                fill="currentColor"
              />
            );
          default:
            return <rect key={key} x={x} y={y} width={s} height={s} fill="currentColor" />;
        }
      })}
    </svg>
  );
}

export function EyeIcon({ off = false }: { off?: boolean }) {
  return (
    <svg {...iconProps} width={18} height={18}>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  );
}

// Glyphs for each QR content type
const TYPE_PATHS: Readonly<Record<TypeIconKind, ReactNode>> = {
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  text: <path d="M5 6h14M5 11h14M5 16h9" />,
  wifi: (
    <>
      <path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.6 15.9a5 5 0 0 1 6.8 0" />
      <path d="M12 19.5h.01" strokeWidth="2.6" />
    </>
  ),
  contact: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="9" cy="11" r="2.5" />
      <path d="M5.5 17a3.5 3.5 0 0 1 7 0M15 10h3M15 14h3" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  sms: (
    <>
      <path d="M20 15a2 2 0 0 1-2 2H9l-5 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2Z" />
      <path d="M8 9h8M8 12.5h5" />
    </>
  ),
  phone: (
    <path d="M6.6 3.5h2.9l1.5 4.2-2 1.4a11 11 0 0 0 5.9 5.9l1.4-2 4.2 1.5v2.9a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z" />
  ),
};

export function TypeIcon({ kind }: { kind: TypeIconKind }) {
  return <svg {...iconProps}>{TYPE_PATHS[kind]}</svg>;
}

export function HistoryIcon() {
  return (
    <svg {...iconProps}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5" />
      <path d="M3.5 4v4.5H8M12 7.5V12l3 2" />
    </svg>
  );
}

export function TrashIcon() {
  return (
    <svg {...iconProps} width={18} height={18}>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  );
}

export function BookmarkIcon() {
  return (
    <svg {...iconProps} width={16} height={16}>
      <path d="M6 3h12v18l-6-4.5L6 21V3Z" />
    </svg>
  );
}

export function SingleIcon() {
  return (
    <svg {...iconProps}>
      <rect x="5" y="5" width="14" height="14" rx="2" />
      <path d="M9 9h2v2H9zM13 13h2v2h-2z" />
    </svg>
  );
}

export function GridIcon() {
  return (
    <svg {...iconProps}>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </svg>
  );
}

export function TableIcon() {
  return (
    <svg {...iconProps}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 9.5h16M4 15h16M10 9.5V20" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg {...iconProps}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function CameraIcon() {
  return (
    <svg {...iconProps}>
      <path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

export function CameraOffIcon() {
  return (
    <svg {...iconProps}>
      <path d="M9.5 4h5L16 6h2a2 2 0 0 1 2 2v8.5M20 20H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2" />
      <path d="M9.8 10.8a3.5 3.5 0 0 0 4.9 4.9M3 3l18 18" />
    </svg>
  );
}

// Viewfinder corners around a code: the Scan mode
export function ScanIcon() {
  return (
    <svg {...iconProps}>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M4 12h16" />
    </svg>
  );
}

// A small QR glyph: the Create mode
export function QrIcon() {
  return (
    <svg {...iconProps}>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h.01M18 14h2" />
    </svg>
  );
}

export function ExternalIcon() {
  return (
    <svg {...iconProps} width={18} height={18}>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </svg>
  );
}

export function SwitchCameraIcon() {
  return (
    <svg {...iconProps}>
      <path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
      <path d="M9 12a3 3 0 0 1 5.2-2M15 14a3 3 0 0 1-5.2 2M14.5 8v2.2h-2.2M9.5 18v-2.2h2.2" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg {...iconProps} width={18} height={18}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

export function EditIcon() {
  return (
    <svg {...iconProps} width={18} height={18}>
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Z" />
      <path d="m13.5 6.5 4 4" />
    </svg>
  );
}
