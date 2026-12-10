import { useId } from "react";
import { ShapeIcon } from "./icons.jsx";

// A row of visual radio tiles built on native radio inputs,
// so arrow keys, focus and screen readers work out of the box.
export default function OptionPicker({ legend, options, value, onChange, iconPrefix = "" }) {
  const name = useId();
  return (
    <fieldset className="field">
      <legend className="field-label">{legend}</legend>
      <div className="tiles">
        {options.map((opt) => (
          <label key={opt.value} className="tile">
            <input
              type="radio"
              className="visually-hidden"
              name={name}
              value={opt.value}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
            />
            <span className="tile-body">
              <ShapeIcon kind={`${iconPrefix}${opt.value}`} />
              <span className="tile-label">{opt.label}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
