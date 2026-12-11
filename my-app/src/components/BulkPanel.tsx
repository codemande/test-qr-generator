import { useEffect, useId, useRef, useState } from "react";
import QrCodeTile from "./QrCodeTile";
import TypePicker from "./TypePicker";
import { AlertIcon, CloseIcon, DownloadIcon, TableIcon, UploadIcon } from "./icons";
import { QR_TYPE_MAP } from "../lib/qrTypes";
import { BULK_TYPE_MAP, BULK_TYPES, MAX_BULK_ROWS, type BulkTypeId } from "../lib/bulk";
import type { BulkApi } from "../hooks/useBulk";
import type { QrStyle } from "../lib/models";
import type { TypePickerItem } from "./TypePicker";

const PICKER_TYPES: readonly TypePickerItem<BulkTypeId>[] = BULK_TYPES.map((t) => ({
  ...t,
  icon: QR_TYPE_MAP[t.id].icon,
}));
const PREVIEW_COUNT = 6;

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

// Bulk mode, step 1: load a CSV, map its columns and review what will be generated
export default function BulkPanel({ bulk, style }: { bulk: BulkApi; style: QrStyle }) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pasted, setPasted] = useState("");
  const [focusMapping, setFocusMapping] = useState(0);

  const { source, mapping, labels, result, loading, loadError } = bulk;

  // After a load, move focus to the mapping so keyboard users land on what's new
  const afterLoad = (ok: boolean) => {
    if (ok) setFocusMapping((n) => n + 1);
  };

  useEffect(() => {
    if (focusMapping) headingRef.current?.focus();
  }, [focusMapping]);

  const pickFile = async (file: File | undefined) => {
    const ok = await bulk.loadFile(file);
    if (inputRef.current) inputRef.current.value = "";
    afterLoad(ok);
  };

  const loadPasted = async () => {
    const ok = await bulk.loadText(pasted, "Pasted text");
    if (ok) setPasted("");
    afterLoad(ok);
  };

  const fileInput = (
    <input
      ref={inputRef}
      id={`${id}-file`}
      type="file"
      accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
      className="visually-hidden"
      aria-describedby={`${id}-file-hint`}
      onChange={(e) => void pickFile(e.target.files?.[0])}
    />
  );

  const loadErrorText = loadError && (
    <p id={`${id}-load-error`} className="field-hint is-error" role="alert">
      <AlertIcon /> {loadError}
    </p>
  );

  if (!source || !mapping || !result) {
    return (
      <div className="bulk">
        <p className="bulk-intro">
          Make up to {MAX_BULK_ROWS} codes at once from a spreadsheet. Each row becomes one code with the style and logo
          you pick below, and you download them together as a ZIP.
        </p>

        <div className="field">
          <label
            htmlFor={`${id}-file`}
            className={`dropzone dropzone-lg${dragging ? " is-dragging" : ""}`}
            aria-busy={loading}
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
              void pickFile(e.dataTransfer.files[0]);
            }}
          >
            <span className="dropzone-icon">
              <UploadIcon />
            </span>
            <span className="dropzone-text">
              <strong>{loading ? "Reading your file…" : "Upload a CSV file"}</strong>
              <span id={`${id}-file-hint`}>Drag and drop or click to choose. Up to {MAX_BULK_ROWS} rows, 1 MB.</span>
            </span>
          </label>
          {fileInput}
          {loadErrorText}
        </div>

        <div className="bulk-starters">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              void bulk.loadSample().then(afterLoad);
            }}
          >
            <TableIcon /> Try with sample data
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={bulk.downloadSample}>
            <DownloadIcon /> Download CSV template
          </button>
        </div>

        <details className="encoded bulk-paste">
          <summary>Paste CSV text instead</summary>
          <div className="field">
            <label className="field-label" htmlFor={`${id}-paste`}>
              CSV text
            </label>
            <textarea
              id={`${id}-paste`}
              className="input textarea mono"
              rows={5}
              spellCheck={false}
              placeholder={"url,file_name\nexample.com,home\nexample.com/menu,menu"}
              value={pasted}
              onChange={(e) => {
                setPasted(e.target.value);
              }}
            />
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void loadPasted()}
            disabled={!pasted.trim() || loading}
          >
            Use this text
          </button>
        </details>
      </div>
    );
  }

  const { jobs, errors, dataRows, skipped } = result;
  const typeHint = BULK_TYPE_MAP[mapping.typeId].hint;
  const firstValue = (column: number): string => {
    const row = source.rows[mapping.hasHeader ? 1 : 0];
    const value = (row?.cells[column] ?? "").trim();
    return value.length > 48 ? `${value.slice(0, 47)}…` : value;
  };

  return (
    <div className="bulk">
      <div className="bulk-file">
        <span className="bulk-file-icon" aria-hidden="true">
          <TableIcon />
        </span>
        <div className="bulk-file-meta">
          <span className="logo-name" title={source.name}>
            {source.name}
          </span>
          <span className="field-hint">
            {plural(dataRows, "row")}, {plural(source.columnCount, "column")} · {source.delimiterName} separated
          </span>
        </div>
        <div className="logo-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              inputRef.current?.click();
            }}
          >
            Replace
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={bulk.clear}
            disabled={Boolean(bulk.progress)}
            aria-label={`Remove ${source.name}`}
          >
            <CloseIcon /> Clear
          </button>
        </div>
        {fileInput}
        <span id={`${id}-file-hint`} hidden>
          Choose another CSV file to replace {source.name}
        </span>
      </div>
      {loadErrorText}

      {source.warnings.length > 0 && (
        <div className="callout callout-warning">
          <AlertIcon />
          <span>
            Some rows may be malformed: {source.warnings.join(" ")} Check quotes in your file if results look wrong.
          </span>
        </div>
      )}

      <h3 className="bulk-subhead" ref={headingRef} tabIndex={-1}>
        Map your columns
      </h3>

      <label className="check">
        <input
          type="checkbox"
          checked={mapping.hasHeader}
          onChange={(e) => {
            bulk.updateMapping({ hasHeader: e.target.checked });
          }}
        />
        <span>First row is a header (column names)</span>
      </label>

      <div className="split">
        <div className="field">
          <label className="field-label" htmlFor={`${id}-content`}>
            Content column
          </label>
          <select
            id={`${id}-content`}
            className="input select"
            value={mapping.contentColumn}
            aria-describedby={`${id}-content-hint`}
            onChange={(e) => {
              bulk.updateMapping({ contentColumn: Number(e.target.value) });
            }}
          >
            {labels.map((label, i) => (
              <option key={label} value={i}>
                {label}
              </option>
            ))}
          </select>
          <p id={`${id}-content-hint`} className="field-hint truncate">
            {firstValue(mapping.contentColumn) ? (
              <>
                First value: <span className="mono">{firstValue(mapping.contentColumn)}</span>
              </>
            ) : (
              "What each code encodes."
            )}
          </p>
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-name`}>
            File name column <span className="field-value">Optional</span>
          </label>
          <select
            id={`${id}-name`}
            className="input select"
            value={mapping.nameColumn}
            aria-describedby={`${id}-name-hint`}
            onChange={(e) => {
              bulk.updateMapping({ nameColumn: Number(e.target.value) });
            }}
          >
            <option value={-1}>None: name files automatically</option>
            {labels.map((label, i) =>
              i === mapping.contentColumn ? null : (
                <option key={label} value={i}>
                  {label}
                </option>
              )
            )}
          </select>
          <p id={`${id}-name-hint`} className="field-hint">
            Unsafe characters are replaced and repeats get -2, -3.
          </p>
        </div>
      </div>

      <TypePicker
        types={PICKER_TYPES}
        value={mapping.typeId}
        onChange={(typeId) => {
          bulk.updateMapping({ typeId });
        }}
        legend="Each row is a"
        hint={typeHint}
        className="type-options-5"
      />

      <div className="bulk-summary" role="status">
        <span className={`bulk-stat${jobs.length ? " is-ok" : ""}`}>
          <strong>{jobs.length}</strong> ready
        </span>
        <span className={`bulk-stat${errors.length ? " is-error" : ""}`}>
          <strong>{errors.length}</strong> skipped
        </span>
        <span className="bulk-stat">
          <strong>{dataRows}</strong> rows in file
        </span>
        <span className="visually-hidden">
          {plural(jobs.length, "code")} ready, {plural(errors.length, "row")} skipped.
        </span>
      </div>

      {skipped > 0 && (
        <p className="callout callout-warning">
          <AlertIcon /> Only the first {MAX_BULK_ROWS} rows are used. {plural(skipped, "row")} after that{" "}
          {skipped === 1 ? "was" : "were"} left out: split the file to make more.
        </p>
      )}

      {jobs.length > 0 && (
        <div className="field">
          <span className="field-label" id={`${id}-preview`}>
            Preview {jobs.length > PREVIEW_COUNT ? `(first ${PREVIEW_COUNT} of ${jobs.length})` : ""}
          </span>
          <ul className="bulk-grid" aria-labelledby={`${id}-preview`}>
            {jobs.slice(0, PREVIEW_COUNT).map((job) => (
              <li key={job.line} className="bulk-tile">
                <QrCodeTile data={job.data} style={style} />
                <span className="bulk-tile-name" title={job.fileName}>
                  {job.fileName}
                </span>
                <span className="bulk-tile-row">Row {job.line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {errors.length > 0 && (
        <details className="bulk-errors" open={errors.length <= 5}>
          <summary>
            <AlertIcon /> {plural(errors.length, "row")} will be skipped
          </summary>
          <ul className="bulk-error-list">
            {errors.map((e) => (
              <li key={e.line}>
                <span className="bulk-error-row">Row {e.line}</span>
                <span>{e.message}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
