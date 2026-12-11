import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from "react";
import QRCodeStyling from "qr-code-styling";
import "./App.css";

import ThemeToggle from "./components/ThemeToggle";
import OptionPicker from "./components/OptionPicker";
import ColorField from "./components/ColorField";
import LogoPicker from "./components/LogoPicker";
import QrPreview from "./components/QrPreview";
import TypePicker from "./components/TypePicker";
import PayloadForm from "./components/PayloadForm";
import HistoryPanel from "./components/HistoryPanel";
import BulkPanel from "./components/BulkPanel";
import BulkExport from "./components/BulkExport";
import LazyBoundary from "./components/LazyBoundary";
import QrLoader, { QrLoaderMark } from "./components/QrLoader";
import useHistory from "./hooks/useHistory";
import useBulk from "./hooks/useBulk";
import {
  AlertIcon,
  CopyIcon,
  DownloadIcon,
  FileIcon,
  GridIcon,
  QrIcon,
  ResetIcon,
  ScanIcon,
  ServerIcon,
  ShareIcon,
  SingleIcon,
} from "./components/icons";

import { fieldId, initialValues, QR_TYPES, qrTypeView, resolvePayload, withTypeValues } from "./lib/qrTypes";
import { capacityError } from "./lib/payloads";
import { entryLabel, type HistoryEntry } from "./lib/history";
import { errorName, isAbortError } from "./lib/errors";
import type { FieldValue, FieldValues, Notice, QrPayload, QrStyle, QrTypeId } from "./lib/models";
import type { ComponentType } from "react";
import { scanWarning } from "./lib/color";
import { API_URL, ApiError, fetchServerPng, saveBlob, WAKING_MESSAGE_DELAY_MS } from "./lib/api";
import { wakeServer } from "./lib/warmup";
import { buildQrPdf, canShareFiles, defaultPaper } from "./lib/exporters";
import {
  buildQrOptions,
  COLOR_PRESETS,
  CORNER_CENTER_STYLES,
  CORNER_FRAME_STYLES,
  DEFAULT_STYLE,
  DOT_STYLES,
  EC_LEVELS,
  EXPORT_SIZES,
  PLACEHOLDER_DATA,
  renderQrBlob,
} from "./lib/qr";

type View = "create" | "scan";
type Mode = "single" | "bulk";
type BusyAction = "png" | "svg" | "pdf" | "copy" | "share" | "server";
/** Background wake-up of the free-tier backend; "off" when no API is configured */
type ServerStatus = "waking" | "ready" | "offline" | "off";

interface Switch<Id extends string> {
  id: Id;
  label: string;
  Icon: ComponentType;
}

const canCopyImage =
  typeof window !== "undefined" &&
  "ClipboardItem" in window &&
  // clipboard is undefined on insecure pages
  typeof (navigator.clipboard as Clipboard | undefined)?.write === "function";

// Only offer Share where the browser can share an image file (mostly phones, Safari, Edge)
const canShare = canShareFiles();
const PAPER = defaultPaper();
const PAPER_LABEL = PAPER === "letter" ? "Letter" : "A4";
const PDF_IMAGE_SIZE = 1536;

// Scan mode (camera, image decoding, payload parsing) is its own chunk, loaded on first use
const ScanView = lazy(() => import("./components/ScanView"));

const VIEWS: readonly Switch<View>[] = [
  { id: "create", label: "Create", Icon: QrIcon },
  { id: "scan", label: "Scan", Icon: ScanIcon },
];

const viewFromHash = (): View => (typeof window !== "undefined" && window.location.hash === "#scan" ? "scan" : "create");

const MODES: readonly Switch<Mode>[] = [
  { id: "single", label: "Single", Icon: SingleIcon },
  { id: "bulk", label: "Bulk from CSV", Icon: GridIcon },
];

const SERVER_STATUS_TEXT: Readonly<Record<Exclude<ServerStatus, "off">, string>> = {
  waking: "Server waking up…",
  ready: "Server ready",
  offline: "Server asleep: the first request can take up to a minute",
};

function App() {
  const ids = useId();

  const [view, setView] = useState<View>(viewFromHash);
  const [mode, setMode] = useState<Mode>("single");
  const [typeId, setTypeId] = useState<QrTypeId>("url");
  const [values, setValues] = useState(initialValues);
  // Fields left with something typed, per type
  const [touched, setTouched] = useState<Partial<Record<QrTypeId, Partial<Record<string, true>>>>>({});
  // Types where an export was blocked by errors
  const [attempted, setAttempted] = useState<Partial<Record<QrTypeId, boolean>>>({});
  const [style, setStyle] = useState<QrStyle>(DEFAULT_STYLE);
  const [logoName, setLogoName] = useState("");
  const [exportSize, setExportSize] = useState(1024);
  const [busy, setBusy] = useState<BusyAction | null>(null);
  const [waking, setWaking] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerStatus>(API_URL ? "waking" : "off");

  // Ping /health quietly on load so the API button is warm by the time someone uses it
  useEffect(() => {
    if (!API_URL) return undefined;
    const controller = new AbortController();
    void wakeServer({ apiUrl: API_URL, signal: controller.signal }).then((status) => {
      if (status !== "aborted") setServerStatus((s) => (s === "ready" ? s : status));
    });
    return () => {
      controller.abort();
    };
  }, []);
  const [notice, setNotice] = useState<Notice | null>(null);

  // #scan in the address opens Scan mode, so it can be bookmarked or linked
  useEffect(() => {
    const url = new URL(window.location.href);
    url.hash = view === "scan" ? "scan" : "";
    window.history.replaceState(window.history.state, "", url.href.replace(/#$/, ""));
  }, [view]);

  useEffect(() => {
    const onHash = () => {
      setView(viewFromHash());
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
    };
  }, []);
  const history = useHistory();
  // Field to focus once a restored design has rendered: { typeId, name }
  const [focusRequest, setFocusRequest] = useState<{ typeId: QrTypeId; name: string } | null>(null);
  // Last PNG rendered for sharing, so a retry after a lost tap permission is instant
  const shareCache = useRef<{ key: string; file: File | null }>({ key: "", file: null });

  const type = qrTypeView(typeId);
  const typeValues: FieldValues = values[typeId];
  const payload = resolvePayload(typeId, typeValues);
  const hasLogo = Boolean(style.logo);
  const effectiveEc = hasLogo ? "H" : style.ecLevel;
  // A valid form can still be too long to fit, depending on error correction
  const tooLong = payload.isValid ? capacityError(payload.data, effectiveEc, { hasLogo }) : "";
  const isValid = payload.isValid && !tooLong;
  const data = isValid ? payload.data : PLACEHOLDER_DATA;
  const fileName = isValid ? payload.fileName : "qr-code";
  const visibleErrors = new Set(
    attempted[typeId] ? Object.keys(payload.errors) : Object.keys(touched[typeId] ?? {})
  );
  const contrastWarning = scanWarning(style.fg, style.bg);

  // Bulk mode previews the first valid row of the CSV with the current design
  const bulk = useBulk({ style });
  const isBulk = mode === "bulk";
  const firstJob = bulk.result?.jobs[0];
  const previewLive = isBulk ? Boolean(firstJob) : isValid;
  const previewData = isBulk ? (firstJob?.data ?? PLACEHOLDER_DATA) : data;

  const previewOptions = useMemo(() => buildQrOptions({ data: previewData, style }), [previewData, style]);

  const updateStyle = (patch: Partial<QrStyle>) => setStyle((s) => ({ ...s, ...patch }));

  const changeType = (id: QrTypeId) => {
    setTypeId(id);
    setNotice(null);
  };

  const setField = (name: string, value: FieldValue) => {
    setValues((all) => withTypeValues(all, typeId, { ...all[typeId], [name]: value }));
  };

  // Like the original URL field: a field shows its error once it is left with something typed
  const touchField = (name: string) => {
    const value = typeValues[name];
    if (typeof value === "string" && value.trim() === "") return;
    setTouched((t) => ({ ...t, [typeId]: { ...t[typeId], [name]: true } }));
  };

  // Gate every export on valid content, and move focus to the first problem
  const requireValid = () => {
    if (isValid) return true;
    setAttempted((a) => ({ ...a, [typeId]: true }));
    setNotice(null);
    const visible = type.fields.filter((f) => !f.visible || f.visible(typeValues));
    const target = visible.find((f) => payload.errors[f.name]) ?? visible[0];
    if (target) document.getElementById(fieldId(ids, typeId, target.name))?.focus();
    return false;
  };

  const exportInstance = (drawType: "svg" | "canvas") =>
    new QRCodeStyling(buildQrOptions({ data, style, size: exportSize, type: drawType }));

  const handleDownload = async (extension: "png" | "svg") => {
    if (busy || !requireValid()) return;
    setBusy(extension);
    setNotice(null);
    try {
      const qr = exportInstance(extension === "svg" ? "svg" : "canvas");
      await qr.download({ name: fileName, extension });
      setNotice({ tone: "success", text: `Downloaded ${extension.toUpperCase()} (${exportSize} × ${exportSize}).` });
      rememberCurrent();
    } catch (err) {
      console.error(err);
      setNotice({ tone: "error", text: "The download failed. Please try again." });
    } finally {
      setBusy(null);
    }
  };

  // PNG of the current design at the chosen export size
  const renderPng = async () => {
    const raw = await renderQrBlob(exportInstance("canvas"), "png");
    return new Blob([raw], { type: "image/png" });
  };

  const handlePdf = async () => {
    if (busy || !requireValid()) return;
    setBusy("pdf");
    setNotice(null);
    try {
      // A fixed 1536 px image: about 325 dpi at the printed 12 cm size, whatever the export size
      const options = buildQrOptions({ data, style, size: PDF_IMAGE_SIZE, type: "canvas" });
      const raw = await renderQrBlob(new QRCodeStyling(options), "png");
      const pdf = await buildQrPdf({
        png: new Blob([raw], { type: "image/png" }),
        paper: PAPER,
        title: `${type.label} QR code`,
        detail: pdfDetail,
        docTitle: fileName,
      });
      saveBlob(pdf, `${fileName}.pdf`);
      setNotice({ tone: "success", text: `Downloaded print-ready PDF (${PAPER_LABEL}).` });
      rememberCurrent();
    } catch (err) {
      console.error(err);
      setNotice({ tone: "error", text: "The PDF could not be created. Please try again." });
    } finally {
      setBusy(null);
    }
  };

  const handleShare = async () => {
    if (busy || !requireValid()) return;
    setBusy("share");
    setNotice(null);
    const key = JSON.stringify([data, style, exportSize]);
    try {
      if (shareCache.current.key !== key) {
        const png = await renderPng();
        shareCache.current = { key, file: new File([png], `${fileName}.png`, { type: "image/png" }) };
      }
      const { file } = shareCache.current;
      if (!file) throw new Error("unsupported");
      const shareData: ShareData = { files: [file], title: `${type.label} QR code` };
      if (!navigator.canShare(shareData)) throw new Error("unsupported");
      await navigator.share(shareData);
      setNotice({ tone: "success", text: "QR code shared." });
      rememberCurrent();
    } catch (err) {
      if (isAbortError(err)) return; // the visitor closed the share sheet
      console.error(err);
      setNotice({
        tone: "error",
        text:
          errorName(err) === "NotAllowedError"
            ? "Your browser needs another tap to share. Press Share again."
            : "Sharing isn't available here. Use Download instead.",
      });
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async () => {
    if (busy || !requireValid()) return;
    setBusy("copy");
    setNotice(null);
    try {
      // Pass a promise so Safari keeps the user-gesture permission while the PNG renders
      const blob = renderPng();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setNotice({ tone: "success", text: "QR code copied to the clipboard." });
      rememberCurrent();
    } catch (err) {
      console.error(err);
      setNotice({ tone: "error", text: "Your browser blocked copying. Use Download instead." });
    } finally {
      setBusy(null);
    }
  };

  // Plain black-and-white PNG from the Express API (kept to demonstrate the backend)
  const handleServerPng = async () => {
    if (busy || !requireValid()) return;
    setBusy("server");
    setNotice(null);
    setWaking(false);
    // Render's free tier sleeps when idle; explain the delay if it's slow
    const wakingTimer = setTimeout(() => setWaking(true), WAKING_MESSAGE_DELAY_MS);
    try {
      const blob = await fetchServerPng({ url: data, margin: 4, ecLevel: effectiveEc });
      saveBlob(blob, `${fileName}-plain.png`);
      setServerStatus("ready");
      setNotice({ tone: "success", text: "Downloaded plain PNG from the API." });
      rememberCurrent();
    } catch (err) {
      // fetchServerPng only throws ApiErrors, whose messages are written for visitors
      setNotice({ tone: "error", text: err instanceof ApiError ? err.message : String(err) });
    } finally {
      clearTimeout(wakingTimer);
      setWaking(false);
      setBusy(null);
    }
  };

  // Recent history: saved after every successful export, or with "Save current"
  const rememberCurrent = () => history.remember({ typeId, values: typeValues, style });
  const saveCurrent = () => requireValid() && rememberCurrent();

  const restoreEntry = (entry: HistoryEntry) => {
    const target = qrTypeView(entry.typeId);
    const current: FieldValues = values[entry.typeId];
    const restored: FieldValues = { ...target.defaults, ...entry.values };
    // Passwords are never saved; keep the one already typed for the same network
    if (entry.secretOmitted && current.ssid === restored.ssid && current.password !== undefined) {
      restored.password = current.password;
    }
    const needsPassword = entry.secretOmitted && !restored.password;
    const logoMissing = entry.hasLogo && !style.logo;

    setTypeId(entry.typeId);
    setValues((all) => withTypeValues(all, entry.typeId, restored));
    setTouched((t) => ({ ...t, [entry.typeId]: {} }));
    setAttempted((a) => ({ ...a, [entry.typeId]: false }));
    // Keep the current logo only if the saved design had one
    setStyle((s) => ({ ...DEFAULT_STYLE, ...entry.style, logo: entry.hasLogo ? s.logo : "" }));
    if (!entry.hasLogo) setLogoName("");
    setNotice({
      tone: "success",
      text: [
        `Restored ${entryLabel(entry)}.`,
        needsPassword && "Enter the Wi-Fi password to finish.",
        logoMissing && "Logos aren't saved, so add yours again.",
      ]
        .filter(Boolean)
        .join(" "),
    });
    setFocusRequest({ typeId: entry.typeId, name: needsPassword ? "password" : (target.fields[0]?.name ?? "") });
  };

  // Move focus (and the page) to the restored form once it has rendered
  useEffect(() => {
    if (!focusRequest) return;
    document.getElementById(fieldId(ids, focusRequest.typeId, focusRequest.name))?.focus();
    setFocusRequest(null);
  }, [focusRequest, ids]);

  // A scanned code fills the matching generator form, ready to restyle
  const loadScanned = ({ typeId: scannedType, values: scanned }: QrPayload) => {
    const target = qrTypeView(scannedType);
    const loaded: FieldValues = { ...target.defaults, ...scanned };
    setView("create");
    setMode("single");
    setTypeId(scannedType);
    setValues((all) => withTypeValues(all, scannedType, loaded));
    // Show problems straight away for anything filled in, such as a Wi-Fi password the form rejects
    setTouched((t) => ({
      ...t,
      [scannedType]: Object.fromEntries(
        Object.entries(loaded)
          .filter(([, v]) => typeof v === "string" && v.trim() !== "")
          .map(([k]) => [k, true])
      ),
    }));
    setAttempted((a) => ({ ...a, [scannedType]: false }));
    setNotice({ tone: "success", text: `Loaded the scanned code into the ${target.label} form. Check it, then style and export it.` });
    setFocusRequest({ typeId: scannedType, name: target.fields[0]?.name ?? "" });
  };

  const resetStyle = () => {
    setStyle(DEFAULT_STYLE);
    setLogoName("");
    setNotice(null);
  };

  // Printed under the QR in the PDF. Never includes secrets such as Wi-Fi passwords.
  const pdfDetail =
    typeId === "url"
      ? data
      : typeId === "wifi" && values.wifi.ssid
        ? `Network: ${values.wifi.ssid}`
        : "";

  const year = new Date().getFullYear();
  const previewLabel = isBulk
    ? firstJob
      ? `Preview of the first code in the batch, ${firstJob.fileName}`
      : "Sample QR code preview. Load a CSV to preview your codes."
    : !isValid
    ? "Sample QR code preview. Fill in the form to create your own."
    : typeId === "url"
      ? `QR code preview for ${data}`
      : `${type.label} QR code preview`;

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="/" aria-label="QR Studio home">
            <span className="brand-mark" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </span>
            <span className="brand-name">QR Studio</span>
          </a>
          <ThemeToggle />
        </div>
      </header>

      <main id="main" className="main" tabIndex={-1}>
        <section className="intro">
          {view === "scan" ? (
            <>
              <h1>Scan a QR code</h1>
              <p>
                Use your camera or an image to see what a code contains before you act on it. Codes are read in your
                browser, so nothing is uploaded.
              </p>
            </>
          ) : (
            <>
              <h1>Design a QR code that fits your brand</h1>
              <p>
                Share a link, Wi-Fi login, contact card and more. Pick a style, add your logo. Everything renders in your
                browser, so the preview updates instantly and your files stay private.
              </p>
            </>
          )}
          <fieldset className="mode-switch view-switch" disabled={Boolean(bulk.progress)}>
            <legend className="visually-hidden">Create or scan</legend>
            {VIEWS.map((v) => (
              <label key={v.id} className="mode-option">
                <input
                  type="radio"
                  className="visually-hidden"
                  name={`${ids}-view`}
                  value={v.id}
                  checked={view === v.id}
                  onChange={() => {
                    setView(v.id);
                    setNotice(null);
                  }}
                />
                <span className="mode-option-body">
                  <v.Icon />
                  {v.label}
                </span>
              </label>
            ))}
          </fieldset>
        </section>

        {view === "scan" ? (
          <LazyBoundary what="The scanner">
            <Suspense fallback={<QrLoader live className="is-page" label="Loading the scanner…" />}>
              <ScanView onLoad={loadScanned} />
            </Suspense>
          </LazyBoundary>
        ) : (
        <div className="layout">
          {/* 1. Content */}
          <section className="card area-content" aria-labelledby={`${ids}-dest`}>
            <div className="card-head">
              <h2 id={`${ids}-dest`} className="card-title">
                <span className="step">1</span> Content
              </h2>
              <fieldset className="mode-switch" disabled={Boolean(bulk.progress)}>
                <legend className="visually-hidden">How many codes</legend>
                {MODES.map((m) => (
                  <label key={m.id} className="mode-option">
                    <input
                      type="radio"
                      className="visually-hidden"
                      name={`${ids}-mode`}
                      value={m.id}
                      checked={mode === m.id}
                      onChange={() => {
                        setMode(m.id);
                        setNotice(null);
                      }}
                    />
                    <span className="mode-option-body">
                      <m.Icon />
                      {m.label}
                    </span>
                  </label>
                ))}
              </fieldset>
            </div>
            {isBulk ? (
              <BulkPanel bulk={bulk} style={style} />
            ) : (
              <>
                <TypePicker types={QR_TYPES} value={typeId} onChange={changeType} />
                <PayloadForm
                  key={typeId}
                  idPrefix={ids}
                  type={type}
                  values={typeValues}
                  errors={payload.errors}
                  visibleErrors={visibleErrors}
                  formError={tooLong}
                  onChange={setField}
                  onBlur={touchField}
                  onSubmit={() => void handleDownload("png")}
                />
                {isValid && (
                  typeId === "url" ? (
                    <p className="field-hint encodes">
                      Encodes <span className="mono">{data}</span>
                    </p>
                  ) : (
                    <details className="encoded">
                      <summary>Show encoded content</summary>
                      <pre className="mono">{data}</pre>
                    </details>
                  )
                )}
              </>
            )}
          </section>

          {/* Preview and export */}
          <aside className="area-preview" aria-labelledby={`${ids}-preview`}>
            <div className="card preview-card">
              <div className="card-head">
                <h2 id={`${ids}-preview`} className="card-title">
                  Preview
                </h2>
                <span className={`badge${previewLive ? " is-live" : ""}`}>
                  {isBulk ? (firstJob ? `Row ${firstJob.line}` : "Sample") : isValid ? "Ready" : "Sample"}
                </span>
              </div>

              <div className={`stage${previewLive ? "" : " is-sample"}`}>
                <QrPreview options={previewOptions} label={previewLabel} />
                {/* Always present, so screen readers hear the loader's message when it appears */}
                <div className={`stage-overlay${busy === "server" ? " is-active" : ""}`} aria-live="polite">
                  {busy === "server" && (
                    <QrLoader
                      label={waking ? "Waking up the server…" : "Contacting the server…"}
                      detail={
                        waking
                          ? "Free hosting sleeps when idle, so the first request can take up to a minute."
                          : "Making a plain black and white PNG."
                      }
                    />
                  )}
                </div>
              </div>

              <dl className="specs">
                <div>
                  <dt>Error correction</dt>
                  <dd>{EC_LEVELS.find((l) => l.value === effectiveEc)?.label}</dd>
                </div>
                <div>
                  <dt>Colors</dt>
                  <dd className="spec-colors">
                    <span className="chip" style={{ background: style.fg }} aria-hidden="true" />
                    <span className="chip" style={{ background: style.bg }} aria-hidden="true" />
                    <span className="mono">{style.fg}</span>
                  </dd>
                </div>
              </dl>

              {contrastWarning && (
                <p className="callout callout-warning" role="status">
                  <AlertIcon /> {contrastWarning}
                </p>
              )}

              <div className="field">
                <label className="field-label" htmlFor={`${ids}-size`}>
                  Export size
                </label>
                <select
                  id={`${ids}-size`}
                  className="input select"
                  value={exportSize}
                  onChange={(e) => setExportSize(Number(e.target.value))}
                >
                  {EXPORT_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s} × {s} px
                    </option>
                  ))}
                </select>
              </div>

              {isBulk ? (
                <BulkExport bulk={bulk} exportSize={exportSize} />
              ) : (
                <>
                  {/* aria-disabled, not disabled, while busy: the pressed button keeps keyboard focus */}
                  <div className="actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      onClick={() => void handleDownload("png")}
                      aria-disabled={busy !== null}
                      aria-busy={busy === "png"}
                    >
                      <DownloadIcon />
                      {busy === "png" ? "Preparing PNG…" : "Download PNG"}
                    </button>
                    <div className="actions-row">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void handleDownload("svg")}
                        aria-disabled={busy !== null}
                        aria-busy={busy === "svg"}
                      >
                        <DownloadIcon />
                        {busy === "svg" ? "Preparing…" : "SVG"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void handlePdf()}
                        aria-disabled={busy !== null}
                        aria-busy={busy === "pdf"}
                        aria-label={busy === "pdf" ? undefined : `Download PDF, ${PAPER_LABEL} page`}
                      >
                        <FileIcon />
                        {busy === "pdf" ? "Preparing…" : "PDF"}
                      </button>
                      {canCopyImage && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => void handleCopy()}
                          aria-disabled={busy !== null}
                          aria-busy={busy === "copy"}
                        >
                          <CopyIcon />
                          {busy === "copy" ? "Copying…" : "Copy"}
                        </button>
                      )}
                      {canShare && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => void handleShare()}
                          aria-disabled={busy !== null}
                          aria-busy={busy === "share"}
                        >
                          <ShareIcon />
                          {busy === "share" ? "Opening…" : "Share"}
                        </button>
                      )}
                    </div>
                    {/* The API only encodes web links */}
                    {typeId === "url" && (
                      <div className="server-action">
                        <button
                          type="button"
                          className="btn btn-link"
                          onClick={() => void handleServerPng()}
                          aria-disabled={busy !== null}
                          aria-busy={busy === "server"}
                          aria-describedby={serverStatus === "off" ? undefined : `${ids}-server-status`}
                        >
                          <ServerIcon />
                          {busy === "server" ? "Contacting server…" : "Plain black & white PNG via API"}
                        </button>
                        {serverStatus !== "off" && (
                          <p id={`${ids}-server-status`} className={`server-status is-${serverStatus}`}>
                            {serverStatus === "waking" ? (
                              <QrLoaderMark size="sm" />
                            ) : (
                              <span className="server-dot" aria-hidden="true" />
                            )}
                            {SERVER_STATUS_TEXT[serverStatus]}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="status-area" aria-live="polite">
                    {notice && (
                      <p
                        className={`callout ${notice.tone === "error" ? "callout-error" : "callout-success"}`}
                        role={notice.tone === "error" ? "alert" : undefined}
                      >
                        {notice.text}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>

          {/* 2-4. Styling */}
          <div className="area-style">
            <section className="card" aria-labelledby={`${ids}-shape`}>
              <div className="card-head">
                <h2 id={`${ids}-shape`} className="card-title">
                  <span className="step">2</span> Shape
                </h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={resetStyle}>
                  <ResetIcon /> Reset all
                </button>
              </div>
              <OptionPicker
                legend="Pattern"
                options={DOT_STYLES}
                value={style.dotType}
                onChange={(v) => updateStyle({ dotType: v })}
              />
              <div className="split">
                <OptionPicker
                  legend="Corner frame"
                  options={CORNER_FRAME_STYLES}
                  value={style.cornerFrameType}
                  iconPrefix="frame-"
                  onChange={(v) => updateStyle({ cornerFrameType: v })}
                />
                <OptionPicker
                  legend="Corner center"
                  options={CORNER_CENTER_STYLES}
                  value={style.cornerCenterType}
                  iconPrefix="center-"
                  onChange={(v) => updateStyle({ cornerCenterType: v })}
                />
              </div>
            </section>

            <section className="card" aria-labelledby={`${ids}-color`}>
              <div className="card-head">
                <h2 id={`${ids}-color`} className="card-title">
                  <span className="step">3</span> Color
                </h2>
              </div>
              <fieldset className="field">
                <legend className="field-label">Presets</legend>
                <div className="presets">
                  {COLOR_PRESETS.map((p) => {
                    const active = p.fg === style.fg && p.bg === style.bg;
                    return (
                      <button
                        key={p.name}
                        type="button"
                        className="preset"
                        aria-pressed={active}
                        onClick={() => updateStyle({ fg: p.fg, bg: p.bg })}
                      >
                        <span className="preset-swatch" style={{ background: p.bg }} aria-hidden="true">
                          <span style={{ background: p.fg }} />
                        </span>
                        <span className="preset-name">{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <div className="split">
                <ColorField label="Foreground" value={style.fg} onChange={(fg) => updateStyle({ fg })} />
                <ColorField label="Background" value={style.bg} onChange={(bg) => updateStyle({ bg })} />
              </div>
            </section>

            <section className="card" aria-labelledby={`${ids}-logo`}>
              <div className="card-head">
                <h2 id={`${ids}-logo`} className="card-title">
                  <span className="step">4</span> Logo
                </h2>
              </div>
              <LogoPicker
                logo={style.logo}
                fileName={logoName}
                onChange={(logo, name) => {
                  updateStyle({ logo });
                  setLogoName(name);
                }}
              />
              {hasLogo && (
                <div className="split">
                  <div className="field">
                    <label className="field-label" htmlFor={`${ids}-logo-size`}>
                      Logo size <span className="field-value">{Math.round(style.logoSize * 100)}%</span>
                    </label>
                    <input
                      id={`${ids}-logo-size`}
                      type="range"
                      className="range"
                      min="0.15"
                      max="0.4"
                      step="0.01"
                      value={style.logoSize}
                      onChange={(e) => updateStyle({ logoSize: Number(e.target.value) })}
                    />
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={style.logoClearBackground}
                      onChange={(e) => updateStyle({ logoClearBackground: e.target.checked })}
                    />
                    <span>Clear dots behind the logo</span>
                  </label>
                </div>
              )}
            </section>

            <details className="card disclosure">
              <summary className="card-head">
                <span className="card-title">Advanced</span>
                <span className="disclosure-icon" aria-hidden="true" />
              </summary>
              <div className="split">
                <div className="field">
                  <label className="field-label" htmlFor={`${ids}-ec`}>
                    Error correction
                  </label>
                  <select
                    id={`${ids}-ec`}
                    className="input select"
                    value={effectiveEc}
                    disabled={hasLogo}
                    aria-describedby={`${ids}-ec-hint`}
                    onChange={(e) => {
                      const level = EC_LEVELS.find((l) => l.value === e.target.value);
                      if (level) updateStyle({ ecLevel: level.value });
                    }}
                  >
                    {EC_LEVELS.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                  <p id={`${ids}-ec-hint`} className="field-hint">
                    {hasLogo
                      ? "Locked to High while a logo is in use."
                      : "Higher levels survive damage but make denser codes."}
                  </p>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor={`${ids}-margin`}>
                    Quiet zone <span className="field-value">{style.margin}px</span>
                  </label>
                  <input
                    id={`${ids}-margin`}
                    type="range"
                    className="range"
                    min="0"
                    max="40"
                    step="2"
                    value={style.margin}
                    onChange={(e) => updateStyle({ margin: Number(e.target.value) })}
                  />
                  <p className="field-hint">Blank border around the code. Scanners like at least 8px.</p>
                </div>
              </div>
            </details>
          </div>

          <div className="area-history">
            <HistoryPanel
              items={history.items}
              problem={history.problem}
              onSave={saveCurrent}
              onRestore={restoreEntry}
              onRemove={history.remove}
              onClear={history.clear}
            />
          </div>
        </div>
        )}
      </main>

      <footer className="footer">
        <p>&copy; {year} JasontheUgoh</p>
      </footer>
    </div>
  );
}

export default App;
