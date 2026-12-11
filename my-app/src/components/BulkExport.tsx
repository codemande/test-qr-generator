import { useEffect, useId, useRef, useState } from "react";
import { CloseIcon, DownloadIcon } from "./icons";
import type { BulkApi } from "../hooks/useBulk";
import type { BulkExtension } from "../lib/bulk";

interface FormatOption {
  value: BulkExtension;
  label: string;
  hint: string;
}

const FORMATS: readonly FormatOption[] = [
  { value: "png", label: "PNG", hint: "Images for print, slides and documents" },
  { value: "svg", label: "SVG", hint: "Vector files that scale to any size" },
];

// Bulk mode export: format, Download ZIP, progress and cancel
export default function BulkExport({ bulk, exportSize }: { bulk: BulkApi; exportSize: number }) {
  const id = useId();
  const [extension, setExtension] = useState<BulkExtension>("png");
  const generateRef = useRef<HTMLButtonElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const wasRunning = useRef(false);

  const { progress, notice } = bulk;
  const count = bulk.result?.jobs.length ?? 0;
  const running = Boolean(progress);

  // Keep keyboard focus on a live control: Cancel while running, Download after
  useEffect(() => {
    if (running) cancelRef.current?.focus();
    else if (wasRunning.current) generateRef.current?.focus();
    wasRunning.current = running;
  }, [running]);

  const percent = progress ? Math.round((progress.done / progress.total) * 100) : 0;
  // Screen readers hear the start and every quarter, not every single code
  const quarter = progress ? Math.floor((progress.done / progress.total) * 4) * 25 : 0;

  return (
    <div className="actions">
      <fieldset className="field" disabled={running}>
        <legend className="field-label">File format</legend>
        <div className="type-options type-options-2">
          {FORMATS.map((f) => (
            <label key={f.value} className="type-option">
              <input
                type="radio"
                className="visually-hidden"
                name={`${id}-format`}
                value={f.value}
                checked={extension === f.value}
                onChange={() => {
                  setExtension(f.value);
                }}
              />
              <span className="type-option-body">
                <span>{f.label}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="field-hint">{FORMATS.find((f) => f.value === extension)?.hint}</p>
      </fieldset>

      {progress ? (
        <div className="bulk-progress">
          <div className="bulk-progress-head">
            <span id={`${id}-progress-label`}>
              Creating code {Math.min(progress.done + 1, progress.total)} of {progress.total}
            </span>
            <span className="mono">{percent}%</span>
          </div>
          <progress
            className="progress"
            max={progress.total}
            value={progress.done}
            aria-labelledby={`${id}-progress-label`}
          />
          <button ref={cancelRef} type="button" className="btn btn-secondary btn-block" onClick={bulk.cancel}>
            <CloseIcon /> Cancel
          </button>
        </div>
      ) : (
        <button
          ref={generateRef}
          type="button"
          className="btn btn-primary btn-block"
          onClick={() => void bulk.generate({ extension, size: exportSize })}
          disabled={count === 0}
          aria-describedby={count === 0 ? `${id}-empty` : undefined}
        >
          <DownloadIcon />
          {count === 0 ? "Download ZIP" : `Download ZIP (${count} code${count === 1 ? "" : "s"})`}
        </button>
      )}
      {count === 0 && !running && (
        <p id={`${id}-empty`} className="field-hint">
          {bulk.source ? "No valid rows yet. Check the column mapping." : "Load a CSV to enable the download."}
        </p>
      )}

      <div className="visually-hidden" aria-live="polite">
        {progress ? (quarter === 0 ? `Creating ${progress.total} codes…` : `${quarter}% done`) : ""}
      </div>
      <div className="status-area" aria-live="polite">
        {notice && (
          <p
            className={`callout callout-${notice.tone === "error" ? "error" : notice.tone === "info" ? "info" : "success"}`}
            role={notice.tone === "error" ? "alert" : undefined}
          >
            {notice.text}
          </p>
        )}
      </div>
    </div>
  );
}
