import { useId } from "react";
import { TypeIcon } from "./icons.jsx";

// Segmented control for the QR content type, built on native radio inputs
// so arrow keys, focus and screen readers work without extra code.
export default function TypePicker({ types, value, onChange, legend = "What should the code open?", hint, className = "" }) {
  const name = useId();
  return (
    <fieldset className="field" aria-describedby={hint ? `${name}-hint` : undefined}>
      <legend className="field-label">{legend}</legend>
      <div className={`type-options ${className}`.trim()}>
        {types.map((t) => (
          <label key={t.id} className="type-option">
            <input
              type="radio"
              className="visually-hidden"
              name={name}
              value={t.id}
              checked={value === t.id}
              onChange={() => onChange(t.id)}
            />
            <span className="type-option-body">
              <TypeIcon kind={t.icon} />
              <span>{t.label}</span>
            </span>
          </label>
        ))}
      </div>
      {hint && (
        <p id={`${name}-hint`} className="field-hint">
          {hint}
        </p>
      )}
    </fieldset>
  );
}
