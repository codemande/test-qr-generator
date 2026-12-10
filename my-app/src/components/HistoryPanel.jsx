import { useEffect, useId, useRef, useState } from "react";
import QrThumb from "./QrThumb.jsx";
import { BookmarkIcon, HistoryIcon, TrashIcon, TypeIcon } from "./icons.jsx";
import { QR_TYPE_MAP } from "../lib/qrTypes.js";
import { entryLabel, timeAgo } from "../lib/history.js";

const PROBLEM_TEXT = {
  unavailable: "This browser blocks local storage (private mode or site settings), so history lasts only until you close the tab.",
  full: "Browser storage is full, so this code could not be saved to history.",
  error: "History could not be saved in this browser.",
};

// Recent codes saved in this browser, with one-click restore
export default function HistoryPanel({ items, problem, onSave, onRestore, onRemove, onClear }) {
  const ids = useId();
  const headingRef = useRef(null);
  const listRef = useRef(null);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState("");
  // After a delete, the index whose Regenerate button should take focus
  const [focusIndex, setFocusIndex] = useState(null);

  useEffect(() => {
    if (focusIndex === null) return;
    const buttons = listRef.current?.querySelectorAll("[data-restore]") ?? [];
    const target = buttons[Math.min(focusIndex, buttons.length - 1)];
    (target ?? headingRef.current)?.focus();
    setFocusIndex(null);
  }, [focusIndex, items]);

  const remove = (entry, index) => {
    onRemove(entry.id);
    setStatus(`Removed ${entryLabel(entry)} from history.`);
    setFocusIndex(index);
  };

  const clearAll = () => {
    onClear();
    setConfirming(false);
    setStatus("History cleared.");
    headingRef.current?.focus();
  };

  const save = () => {
    const saved = onSave();
    if (saved) setStatus("Saved to history.");
  };

  const now = Date.now();

  return (
    <section className="card history" aria-labelledby={`${ids}-title`}>
      <div className="card-head">
        <h2 id={`${ids}-title`} className="card-title" ref={headingRef} tabIndex={-1}>
          <span className="step step-icon" aria-hidden="true">
            <HistoryIcon />
          </span>
          Recent codes
          {items.length > 0 && <span className="history-count">{items.length}</span>}
        </h2>
        <div className="history-tools">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={save}
          >
            <BookmarkIcon /> Save current
          </button>
          {items.length > 0 &&
            (confirming ? (
              <span
                className="history-confirm"
                role="group"
                aria-label="Clear all history?"
                onKeyDown={(e) => e.key === "Escape" && setConfirming(false)}
              >
                <button type="button" className="btn btn-danger btn-sm" onClick={clearAll} autoFocus>
                  Yes, clear {items.length === 1 ? "it" : `all ${items.length}`}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </span>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(true)}>
                <TrashIcon /> Clear all
              </button>
            ))}
        </div>
      </div>

      <p className="field-hint history-note">
        Codes you download, copy or share are kept here, only in this browser. Logos and Wi-Fi passwords are never
        saved.
      </p>

      {problem && (
        <p className={`callout ${problem === "unavailable" ? "callout-info" : "callout-warning"}`}>
          {PROBLEM_TEXT[problem]}
        </p>
      )}

      {items.length === 0 ? (
        <p className="history-empty">No recent codes yet.</p>
      ) : (
        <ul className="history-list" ref={listRef}>
          {items.map((entry, index) => {
            const type = QR_TYPE_MAP[entry.typeId];
            const label = entryLabel(entry);
            const extras = [entry.hasLogo && "logo not saved", entry.secretOmitted && "password not saved"].filter(
              Boolean
            );
            return (
              <li key={entry.id} className="history-item">
                <QrThumb entry={entry} />
                <div className="history-body">
                  <p className="history-label" title={label}>
                    {label}
                  </p>
                  <p className="history-meta">
                    <TypeIcon kind={type.icon} />
                    <span>
                      {type.label} · <time dateTime={new Date(entry.savedAt).toISOString()}>{timeAgo(entry.savedAt, now)}</time>
                    </span>
                  </p>
                  {extras.length > 0 && <p className="history-extra">{extras.join(", ")}</p>}
                </div>
                <div className="history-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    data-restore
                    onClick={() => onRestore(entry)}
                    aria-label={`Regenerate ${type.label} code ${label}`}
                  >
                    Regenerate
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    onClick={() => remove(entry, index)}
                    aria-label={`Delete ${label} from history`}
                    title="Delete"
                  >
                    <TrashIcon />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="visually-hidden" role="status">
        {status}
      </p>
    </section>
  );
}
