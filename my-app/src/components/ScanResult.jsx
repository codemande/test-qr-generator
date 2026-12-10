import { useEffect, useRef, useState } from "react";
import { AlertIcon, CheckIcon, CopyIcon, DownloadIcon, EditIcon, ExternalIcon, EyeIcon, ScanIcon, TypeIcon } from "./icons.jsx";
import { cleanPhone, KIND_LABELS, URL_WARNING_TEXT } from "../lib/scanParse.js";
import { buildVcard } from "../lib/payloads.js";
import { slugify } from "../lib/qrTypes.js";
import { saveBlob } from "../lib/api.js";

const KIND_ICONS = { url: "link", wifi: "wifi", contact: "contact", email: "mail", sms: "sms", phone: "phone", text: "text" };

// Generator form each result can be loaded into
const GENERATOR_LABELS = {
  url: "Link",
  wifi: "Wi-Fi",
  contact: "Contact",
  email: "Email",
  sms: "SMS",
  phone: "Phone",
  text: "Text",
};

// Only build hrefs from parsed, cleaned values, never from the raw scan
const mailtoHref = ({ to, subject, body }) => {
  const params = [];
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body.replace(/\n/g, "\r\n"))}`);
  const recipients = to.map((a) => a.replace(/[?&#%\s]/g, encodeURIComponent)).join(",");
  return `mailto:${recipients}${params.length ? `?${params.join("&")}` : ""}`;
};

function CopyButton({ id, text, what, label = `Copy ${what.toLowerCase()}`, primary = false, copied, onCopy }) {
  return (
    <button type="button" className={`btn ${primary ? "btn-primary" : "btn-secondary"}`} onClick={() => onCopy(id, text, what)}>
      {copied === id ? <CheckIcon /> : <CopyIcon />}
      {copied === id ? "Copied" : label}
    </button>
  );
}

function Row({ label, children, mono = false }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={mono ? "mono" : undefined}>{children}</dd>
    </div>
  );
}

// The decoded content of one code, with actions that fit its type.
// Nothing here opens or connects anything without a click.
export default function ScanResult({ result, headingRef, onLoad, onReset, onAnnounce }) {
  const { parsed, source } = result;
  const [copied, setCopied] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const copiedTimer = useRef(0);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  const copy = async (key, text, what) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      onAnnounce(`${what} copied to the clipboard.`);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(""), 2000);
    } catch {
      onAnnounce("Your browser blocked copying. Select the text and copy it instead.");
    }
  };

  const saveContact = () => {
    const text = /^\s*BEGIN:VCARD/i.test(parsed.raw) ? parsed.raw : buildVcard(parsed.generator.values);
    saveBlob(new Blob([text], { type: "text/vcard;charset=utf-8" }), `${slugify(parsed.name || parsed.organization) || "contact"}.vcf`);
    onAnnounce("Contact file downloaded. Open it to add the contact.");
  };

  let details = null;
  let actions = null;

  switch (parsed.kind) {
    case "url":
      details = (
        <>
          <p className="scan-host">
            <span className="scan-host-label">Opens</span> <strong>{parsed.host}</strong>
          </p>
          <p className="scan-value mono">{parsed.href}</p>
          {parsed.warnings.map((w) => (
            <p key={w} className="callout callout-warning">
              <AlertIcon /> {URL_WARNING_TEXT[w]}
            </p>
          ))}
        </>
      );
      actions = (
        <>
          <a className="btn btn-primary" href={parsed.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
            Open link <ExternalIcon />
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
          <CopyButton copied={copied} onCopy={copy} id="link" text={parsed.href} what="Link" />
        </>
      );
      break;

    case "wifi":
      details = (
        <>
          <dl className="specs scan-specs">
            <Row label="Network">{parsed.ssid}</Row>
            <Row label="Security">{parsed.security}</Row>
            {parsed.hidden && <Row label="Visibility">Hidden network</Row>}
            {parsed.password && (
              <div>
                <dt>Password</dt>
                <dd className="scan-secret">
                  <span className="mono">{showPassword ? parsed.password : "•".repeat(Math.min(parsed.password.length, 16))}</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((s) => !s)}
                  >
                    <EyeIcon off={showPassword} /> {showPassword ? "Hide" : "Show"}
                    <span className="visually-hidden"> password</span>
                  </button>
                </dd>
              </div>
            )}
          </dl>
          <p className="field-hint">
            To join, open your device&apos;s Wi-Fi settings and pick this network. This page never connects you to a network.
          </p>
        </>
      );
      actions = (
        <>
          {parsed.password && <CopyButton copied={copied} onCopy={copy} id="password" text={parsed.password} what="Password" primary />}
          <CopyButton copied={copied} onCopy={copy} id="ssid" text={parsed.ssid} what="Network name" />
        </>
      );
      break;

    case "contact":
      details = (
        <dl className="specs scan-specs">
          {parsed.name && <Row label="Name">{parsed.name}</Row>}
          {parsed.organization && <Row label="Company">{parsed.organization}</Row>}
          {parsed.title && <Row label="Job title">{parsed.title}</Row>}
          {parsed.phones.map((p, i) => (
            <Row key={`p${i}`} label={i ? "Other phone" : "Phone"}>
              {p}
            </Row>
          ))}
          {parsed.emails.map((e, i) => (
            <Row key={`e${i}`} label={i ? "Other email" : "Email"} mono>
              {e}
            </Row>
          ))}
          {parsed.urls.map((u, i) => (
            <Row key={`u${i}`} label="Website" mono>
              {u}
            </Row>
          ))}
          {parsed.addresses.map((a, i) => (
            <Row key={`a${i}`} label="Address">
              {a}
            </Row>
          ))}
        </dl>
      );
      actions = (
        <>
          <button type="button" className="btn btn-primary" onClick={saveContact}>
            <DownloadIcon /> Save contact (.vcf)
          </button>
          {parsed.phones[0] && <CopyButton copied={copied} onCopy={copy} id="phone" text={parsed.phones[0]} what="Phone number" />}
          {parsed.emails[0] && <CopyButton copied={copied} onCopy={copy} id="email" text={parsed.emails[0]} what="Email" />}
        </>
      );
      break;

    case "email":
      details = (
        <dl className="specs scan-specs">
          <Row label="To" mono>
            {parsed.to.join(", ") || "No recipient"}
          </Row>
          {parsed.cc.length > 0 && (
            <Row label="Cc" mono>
              {parsed.cc.join(", ")}
            </Row>
          )}
          {parsed.subject && <Row label="Subject">{parsed.subject}</Row>}
          {parsed.body && (
            <Row label="Message">
              <span className="scan-multiline">{parsed.body}</span>
            </Row>
          )}
        </dl>
      );
      actions = (
        <>
          <a className="btn btn-primary" href={mailtoHref(parsed)}>
            Write email <ExternalIcon />
          </a>
          {parsed.to[0] && <CopyButton copied={copied} onCopy={copy} id="to" text={parsed.to.join(", ")} what="Address" />}
        </>
      );
      break;

    case "sms": {
      const number = cleanPhone(parsed.number);
      details = (
        <dl className="specs scan-specs">
          <Row label="To">{parsed.number}</Row>
          {parsed.message && (
            <Row label="Message">
              <span className="scan-multiline">{parsed.message}</span>
            </Row>
          )}
        </dl>
      );
      actions = (
        <>
          <a
            className="btn btn-primary"
            href={`sms:${number}${parsed.message ? `?body=${encodeURIComponent(parsed.message)}` : ""}`}
          >
            Text this number <ExternalIcon />
          </a>
          <CopyButton copied={copied} onCopy={copy} id="number" text={parsed.number} what="Number" />
          {parsed.message && <CopyButton copied={copied} onCopy={copy} id="message" text={parsed.message} what="Message" />}
        </>
      );
      break;
    }

    case "phone":
      details = (
        <dl className="specs scan-specs">
          <Row label="Number">{parsed.number}</Row>
        </dl>
      );
      actions = (
        <>
          <a className="btn btn-primary" href={`tel:${cleanPhone(parsed.number)}`}>
            Call <ExternalIcon />
          </a>
          <CopyButton copied={copied} onCopy={copy} id="number" text={parsed.number} what="Number" />
        </>
      );
      break;

    default:
      details = (
        <>
          {parsed.scheme && (
            <p className="callout callout-warning">
              <AlertIcon /> This code holds a {parsed.scheme}: link. For your safety it&apos;s shown as text and
              can&apos;t be opened from here.
            </p>
          )}
          <p className="scan-value scan-multiline">{parsed.raw || "(empty)"}</p>
        </>
      );
      actions = <CopyButton copied={copied} onCopy={copy} id="text" text={parsed.raw} what="Text" primary />;
  }

  return (
    <div className="scan-result">
      <div className="scan-result-head">
        <span className="scan-kind-icon" aria-hidden="true">
          <TypeIcon kind={KIND_ICONS[parsed.kind]} />
        </span>
        <div>
          <h3 ref={headingRef} tabIndex={-1} className="scan-result-title">
            {KIND_LABELS[parsed.kind]}
          </h3>
          <p className="scan-source">{source}</p>
        </div>
      </div>

      {details}

      <div className="scan-actions">{actions}</div>

      {parsed.kind !== "text" && (
        <details className="encoded">
          <summary>Show raw content</summary>
          <pre className="mono">{parsed.raw}</pre>
        </details>
      )}

      <div className="scan-followup">
        <button type="button" className="btn btn-secondary" onClick={() => onLoad(parsed.generator)}>
          <EditIcon /> Load into generator
          <span className="visually-hidden"> as a {GENERATOR_LABELS[parsed.generator.typeId]} QR code</span>
        </button>
        <button type="button" className="btn btn-ghost" onClick={onReset}>
          <ScanIcon /> Scan another
        </button>
      </div>
    </div>
  );
}
