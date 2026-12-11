import { useId, useRef, useState } from "react";
import { UploadIcon } from "./icons";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ACCEPTED = ["image/png", "image/jpeg", "image/svg+xml", "image/webp"];

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    // readAsDataURL always produces a string result
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("The file could not be read."));
    };
    reader.readAsDataURL(file);
  });
}

// Upload, preview and remove a center logo. The image never leaves the browser.
interface LogoPickerProps {
  /** Data URL of the current logo, or "" */
  logo: string;
  fileName: string;
  /** Called with "" and "" when the logo is removed */
  onChange: (logo: string, fileName: string) => void;
}

export default function LogoPicker({ logo, fileName, onChange }: LogoPickerProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  const accept = async (file: File | undefined) => {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      setError("Use a PNG, JPG, SVG or WebP image.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError("That image is over 2 MB. Please use a smaller file.");
      return;
    }
    try {
      const dataUrl = await readAsDataUrl(file);
      setError("");
      onChange(dataUrl, file.name);
    } catch {
      setError("That image could not be read. Try another file.");
    }
  };

  const remove = () => {
    onChange("", "");
    setError("");
    if (inputRef.current) inputRef.current.value = "";
    inputRef.current?.focus();
  };

  return (
    <div className="field">
      <span className="field-label" id={`${id}-label`}>
        Center logo
      </span>

      {logo ? (
        <div className="logo-chosen">
          <img src={logo} alt="" className="logo-thumb" />
          <div className="logo-meta">
            <span className="logo-name" title={fileName}>
              {fileName || "Uploaded logo"}
            </span>
            <span className="field-hint">Error correction set to High automatically</span>
          </div>
          <div className="logo-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                inputRef.current?.click();
              }}>
              Replace
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={remove}>
              Remove
            </button>
          </div>
        </div>
      ) : (
        <label
          htmlFor={`${id}-file`}
          className={`dropzone${dragging ? " is-dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => {
            setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void accept(e.dataTransfer.files[0]);
          }}
        >
          <span className="dropzone-icon">
            <UploadIcon />
          </span>
          <span className="dropzone-text">
            <strong>Upload a logo</strong>
            <span>PNG, JPG, SVG or WebP, up to 2 MB</span>
          </span>
        </label>
      )}

      <input
        ref={inputRef}
        id={`${id}-file`}
        type="file"
        accept={ACCEPTED.join(",")}
        className="visually-hidden"
        aria-labelledby={`${id}-label`}
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => void accept(e.target.files?.[0])}
      />

      {error && (
        <p id={`${id}-err`} className="field-hint is-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
