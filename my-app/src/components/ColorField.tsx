import { useId, useState } from "react";
import { parseHex } from "../lib/color";

// A native color picker paired with an editable hex field
interface ColorFieldProps {
  label: string;
  /** "#rrggbb" */
  value: string;
  onChange: (hex: string) => void;
}

export default function ColorField({ label, value, onChange }: ColorFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [syncedValue, setSyncedValue] = useState(value);

  // Keep the text field in step when the value changes from outside (presets, reset)
  if (value !== syncedValue) {
    setSyncedValue(value);
    setDraft(value);
  }

  const invalid = parseHex(draft) === null;

  const commit = (text: string) => {
    setDraft(text);
    const hex = parseHex(text);
    if (hex) onChange(hex);
  };

  return (
    <div className="field">
      <label className="field-label" htmlFor={`${id}-hex`}>
        {label}
      </label>
      <div className={`color-input${invalid ? " is-invalid" : ""}`}>
        <input
          type="color"
          className="color-swatch"
          value={value}
          onChange={(e) => {
            commit(e.target.value);
          }}
          aria-label={`${label} picker`}
        />
        <input
          id={`${id}-hex`}
          type="text"
          className="color-hex"
          value={draft}
          spellCheck="false"
          autoComplete="off"
          maxLength={7}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-err` : undefined}
          onChange={(e) => {
            commit(e.target.value);
          }}
          onBlur={() => {
            setDraft(value);
          }}
        />
      </div>
      {invalid && (
        <p id={`${id}-err`} className="field-hint is-error">
          Use a hex color like #1a2b3c
        </p>
      )}
    </div>
  );
}
