// Small decorative icons. All are aria-hidden: the surrounding control carries the label.

const iconProps = {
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
export function ShapeIcon({ kind }) {
  const cells = [
    [2, 2],
    [13, 2],
    [2, 13],
    [13, 13],
  ];
  const s = 9;
  const solid = { width: 24, height: 24, viewBox: "0 0 24 24", "aria-hidden": true, focusable: "false" };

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
