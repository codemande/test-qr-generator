import { useId } from "react";
import { ShapeIcon } from "./icons";
import type { Option } from "../lib/models";

interface OptionPickerProps<T extends string> {
  legend: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Prefix for ShapeIcon kinds, such as "frame-" */
  iconPrefix?: string;
}

// A row of visual radio tiles built on native radio inputs,
// so arrow keys, focus and screen readers work out of the box.
export default function OptionPicker<T extends string>({
  legend,
  options,
  value,
  onChange,
  iconPrefix = "",
}: OptionPickerProps<T>) {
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
              onChange={() => {
                onChange(opt.value);
              }}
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
