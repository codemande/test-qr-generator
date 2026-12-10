import { useId, useMemo, useRef, useState } from "react";
import QRCodeStyling from "qr-code-styling";
import "./App.css";

import ThemeToggle from "./components/ThemeToggle.jsx";
import OptionPicker from "./components/OptionPicker.jsx";
import ColorField from "./components/ColorField.jsx";
import LogoPicker from "./components/LogoPicker.jsx";
import QrPreview from "./components/QrPreview.jsx";
import {
  AlertIcon,
  CopyIcon,
  DownloadIcon,
  LinkIcon,
  ResetIcon,
  ServerIcon,
} from "./components/icons.jsx";

import { fileNameFor, normalizeUrl, validateUrlInput } from "./lib/url.js";
import { scanWarning } from "./lib/color.js";
import { fetchServerPng, saveBlob, WAKING_MESSAGE_DELAY_MS } from "./lib/api.js";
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
} from "./lib/qr.js";

const canCopyImage =
  typeof window !== "undefined" &&
  "ClipboardItem" in window &&
  Boolean(navigator.clipboard?.write);

function App() {
  const ids = useId();
  const urlInputRef = useRef(null);

  const [url, setUrl] = useState("");
  const [touched, setTouched] = useState(false);
  const [style, setStyle] = useState(DEFAULT_STYLE);
  const [logoName, setLogoName] = useState("");
  const [exportSize, setExportSize] = useState(1024);
  const [busy, setBusy] = useState(null); // "png" | "svg" | "copy" | "server" | null
  const [waking, setWaking] = useState(false);
  const [notice, setNotice] = useState(null); // { tone: "success" | "error", text }

  const urlError = validateUrlInput(url);
  const isValid = urlError === "";
  const showUrlError = touched && !isValid;
  const data = isValid ? normalizeUrl(url) : PLACEHOLDER_DATA;
  const hasLogo = Boolean(style.logo);
  const effectiveEc = hasLogo ? "H" : style.ecLevel;
  const contrastWarning = scanWarning(style.fg, style.bg);

  const previewOptions = useMemo(() => buildQrOptions({ data, style }), [data, style]);

  const updateStyle = (patch) => setStyle((s) => ({ ...s, ...patch }));

  // Gate every export on a valid URL, and move focus to the problem if there is one
  const requireValidUrl = () => {
    if (isValid) return true;
    setTouched(true);
    setNotice(null);
    urlInputRef.current?.focus();
    return false;
  };

  const exportInstance = (type) =>
    new QRCodeStyling(buildQrOptions({ data, style, size: exportSize, type }));

  const handleDownload = async (extension) => {
    if (busy || !requireValidUrl()) return;
    setBusy(extension);
    setNotice(null);
    try {
      const qr = exportInstance(extension === "svg" ? "svg" : "canvas");
      await qr.download({ name: fileNameFor(data), extension });
      setNotice({ tone: "success", text: `Downloaded ${extension.toUpperCase()} (${exportSize} × ${exportSize}).` });
    } catch (err) {
      console.error(err);
      setNotice({ tone: "error", text: "The download failed. Please try again." });
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async () => {
    if (busy || !requireValidUrl()) return;
    setBusy("copy");
    setNotice(null);
    try {
      const qr = exportInstance("canvas");
      // Pass a promise so Safari keeps the user-gesture permission while the PNG renders
      const blob = qr.getRawData("png").then((b) => new Blob([b], { type: "image/png" }));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setNotice({ tone: "success", text: "QR code copied to the clipboard." });
    } catch (err) {
      console.error(err);
      setNotice({ tone: "error", text: "Your browser blocked copying. Use Download instead." });
    } finally {
      setBusy(null);
    }
  };

  // Plain black-and-white PNG from the Express API (kept to demonstrate the backend)
  const handleServerPng = async () => {
    if (busy || !requireValidUrl()) return;
    setBusy("server");
    setNotice(null);
    setWaking(false);
    // Render's free tier sleeps when idle; explain the delay if it's slow
    const wakingTimer = setTimeout(() => setWaking(true), WAKING_MESSAGE_DELAY_MS);
    try {
      const blob = await fetchServerPng({ url: data, margin: 4, ecLevel: effectiveEc });
      saveBlob(blob, `${fileNameFor(data)}-plain.png`);
      setNotice({ tone: "success", text: "Downloaded plain PNG from the API." });
    } catch (err) {
      setNotice({ tone: "error", text: err.message });
    } finally {
      clearTimeout(wakingTimer);
      setWaking(false);
      setBusy(null);
    }
  };

  const resetStyle = () => {
    setStyle(DEFAULT_STYLE);
    setLogoName("");
    setNotice(null);
  };

  const year = new Date().getFullYear();
  const previewLabel = isValid
    ? `QR code preview for ${data}`
    : "Sample QR code preview. Enter a URL to create your own.";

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
          <h1>Design a QR code that fits your brand</h1>
          <p>
            Paste a link, pick a style, add your logo. Everything renders in your
            browser, so the preview updates instantly and your files stay private.
          </p>
        </section>

        <div className="layout">
          {/* 1. Destination */}
          <section className="card area-content" aria-labelledby={`${ids}-dest`}>
            <div className="card-head">
              <h2 id={`${ids}-dest`} className="card-title">
                <span className="step">1</span> Destination
              </h2>
            </div>
            <form
              className="field"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                handleDownload("png");
              }}
            >
              <label className="field-label" htmlFor={`${ids}-url`}>
                Website URL
              </label>
              <div className={`input-group${showUrlError ? " is-invalid" : ""}`}>
                <span className="input-adornment">
                  <LinkIcon />
                </span>
                <input
                  ref={urlInputRef}
                  id={`${ids}-url`}
                  className="input"
                  type="text"
                  inputMode="url"
                  autoComplete="url"
                  autoCapitalize="off"
                  spellCheck="false"
                  placeholder="example.com"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onBlur={() => url.trim() && setTouched(true)}
                  aria-invalid={showUrlError}
                  aria-describedby={`${ids}-url-hint`}
                />
              </div>
              <p
                id={`${ids}-url-hint`}
                className={`field-hint${showUrlError ? " is-error" : ""}`}
                role={showUrlError ? "alert" : undefined}
              >
                {showUrlError ? (
                  <>
                    <AlertIcon /> {urlError}
                  </>
                ) : isValid ? (
                  <>
                    Encodes <span className="mono">{data}</span>
                  </>
                ) : (
                  "We add https:// for you if it's missing."
                )}
              </p>
            </form>
          </section>

          {/* Preview and export */}
          <aside className="area-preview" aria-labelledby={`${ids}-preview`}>
            <div className="card preview-card">
              <div className="card-head">
                <h2 id={`${ids}-preview`} className="card-title">
                  Preview
                </h2>
                <span className={`badge${isValid ? " is-live" : ""}`}>
                  {isValid ? "Ready" : "Sample"}
                </span>
              </div>

              <div className={`stage${isValid ? "" : " is-sample"}`}>
                <QrPreview options={previewOptions} label={previewLabel} />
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

              <div className="actions">
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => handleDownload("png")}
                  disabled={busy !== null}
                  aria-busy={busy === "png"}
                >
                  <DownloadIcon />
                  {busy === "png" ? "Preparing PNG…" : "Download PNG"}
                </button>
                <div className="actions-row">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleDownload("svg")}
                    disabled={busy !== null}
                    aria-busy={busy === "svg"}
                  >
                    <DownloadIcon />
                    {busy === "svg" ? "Preparing…" : "SVG"}
                  </button>
                  {canCopyImage && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleCopy}
                      disabled={busy !== null}
                      aria-busy={busy === "copy"}
                    >
                      <CopyIcon />
                      {busy === "copy" ? "Copying…" : "Copy"}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-link"
                  onClick={handleServerPng}
                  disabled={busy !== null}
                  aria-busy={busy === "server"}
                >
                  <ServerIcon />
                  {busy === "server" ? "Contacting server…" : "Plain black & white PNG via API"}
                </button>
              </div>

              <div className="status-area" aria-live="polite">
                {waking && (
                  <p className="callout callout-info">
                    Waking up the server (free hosting sleeps when idle). The first
                    request can take up to a minute.
                  </p>
                )}
                {notice && (
                  <p
                    className={`callout ${notice.tone === "error" ? "callout-error" : "callout-success"}`}
                    role={notice.tone === "error" ? "alert" : undefined}
                  >
                    {notice.text}
                  </p>
                )}
              </div>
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
                    onChange={(e) => updateStyle({ ecLevel: e.target.value })}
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
        </div>
      </main>

      <footer className="footer">
        <p>&copy; {year} Codemande Tech</p>
      </footer>
    </div>
  );
}

export default App;
