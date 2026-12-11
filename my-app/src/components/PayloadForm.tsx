import { useState, type KeyboardEvent } from "react";
import { AlertIcon, EyeIcon, LinkIcon } from "./icons";
import { fieldId } from "../lib/qrTypes";
import type { FieldErrors, FieldValue, FieldValues, QrTypeView } from "../lib/models";

const ADORNMENTS = { link: LinkIcon } as const;

interface PayloadFormProps {
  idPrefix: string;
  type: QrTypeView;
  values: FieldValues;
  errors: FieldErrors;
  /** Fields whose errors may show */
  visibleErrors: ReadonlySet<string>;
  /** Error about the whole payload, such as being too long */
  formError: string;
  onChange: (name: string, value: FieldValue) => void;
  onBlur: (name: string) => void;
  onSubmit: () => void;
}

// Renders the fields of one QR type from its definition in lib/qrTypes.js.
// Errors only show for fields in `visibleErrors`, so people aren't scolded while typing.
export default function PayloadForm({
  idPrefix,
  type,
  values,
  errors,
  visibleErrors,
  formError,
  onChange,
  onBlur,
  onSubmit,
}: PayloadFormProps) {
  const [revealed, setRevealed] = useState<Partial<Record<string, boolean>>>({});
  const fields = type.fields.filter((f) => !f.visible || f.visible(values));

  // Enter in a single-line input exports, as it did with the original URL form
  const submitOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <form
      className="form-grid"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {type.note && <p className="form-note">{type.note}</p>}

      {fields.map((field) => {
        const id = fieldId(idPrefix, type.id, field.name);
        const hintId = `${id}-hint`;
        const value = values[field.name];
        const error = visibleErrors.has(field.name) ? (errors[field.name] ?? "") : "";
        const fieldClass = `field${field.half ? " is-half" : ""}`;

        if (field.kind === "checkbox") {
          return (
            <label key={field.name} className={`check ${fieldClass}`}>
              <input
                id={id}
                type="checkbox"
                checked={Boolean(value)}
                onChange={(e) => {
                  onChange(field.name, e.target.checked);
                }}
              />
              <span>{field.label}</span>
            </label>
          );
        }

        const hint = error ? (
          <>
            <AlertIcon /> {error}
          </>
        ) : (
          field.hint
        );

        const common = {
          id,
          // Only checkboxes hold booleans, and they returned above
          value: typeof value === "string" ? value : "",
          onChange: (e: { target: { value: string } }) => {
            onChange(field.name, e.target.value);
          },
          onBlur: () => {
            onBlur(field.name);
          },
          "aria-invalid": Boolean(error),
          "aria-required": field.required || undefined,
          "aria-describedby": hint ? hintId : undefined,
        };

        let control;
        if (field.kind === "select") {
          control = (
            <select {...common} className="input select">
              {field.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          );
        } else if (field.kind === "textarea") {
          control = (
            <textarea
              {...common}
              className={`input textarea${error ? " is-invalid" : ""}`}
              rows={field.rows ?? 3}
              placeholder={field.placeholder}
              autoComplete={field.autoComplete}
            />
          );
        } else {
          const isPassword = field.kind === "password";
          const shown = isPassword && revealed[field.name] === true;
          const Adornment = field.adornment ? ADORNMENTS[field.adornment] : undefined;
          control = (
            <div
              className={`input-group${error ? " is-invalid" : ""}${Adornment ? " has-adornment" : ""}${
                isPassword ? " has-action" : ""
              }`}
            >
              {Adornment && (
                <span className="input-adornment">
                  <Adornment />
                </span>
              )}
              <input
                {...common}
                className="input"
                type={isPassword ? (shown ? "text" : "password") : field.type ?? "text"}
                inputMode={field.inputMode}
                autoComplete={field.autoComplete}
                autoCapitalize={field.inputMode || isPassword ? "off" : undefined}
                spellCheck={field.inputMode || isPassword ? false : undefined}
                placeholder={field.placeholder}
                onKeyDown={submitOnEnter}
              />
              {isPassword && (
                <button
                  type="button"
                  className="input-action"
                  aria-pressed={shown}
                  aria-label={shown ? "Hide password" : "Show password"}
                  aria-controls={id}
                  onClick={() => {
                    setRevealed((r) => ({ ...r, [field.name]: !r[field.name] }));
                  }}
                >
                  <EyeIcon off={shown} />
                </button>
              )}
            </div>
          );
        }

        return (
          <div key={field.name} className={fieldClass}>
            <label className="field-label" htmlFor={id}>
              {field.label}
              {!field.required && !type.note && field.kind !== "select" && (
                <span className="field-value">Optional</span>
              )}
            </label>
            {control}
            {hint && (
              <p id={hintId} className={`field-hint${error ? " is-error" : ""}`} role={error ? "alert" : undefined}>
                {hint}
              </p>
            )}
          </div>
        );
      })}

      {formError && (
        <p className="callout callout-error form-error" role="alert">
          <AlertIcon /> {formError}
        </p>
      )}
    </form>
  );
}
