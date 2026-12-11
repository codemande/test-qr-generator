import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AlertIcon, CheckIcon, CopyIcon, DownloadIcon, EditIcon, ExternalIcon, EyeIcon, ScanIcon, TypeIcon } from "./icons";
import { cleanPhone, KIND_LABELS, URL_WARNING_TEXT, type ParsedScan, type ScanEmail, type ScanKind } from "../lib/scanParse";
import type { QrPayload, QrTypeId, TypeIconKind } from "../lib/models";
import { buildVcard } from "../lib/payloads";
import { slugify } from "../lib/qrTypes";
import { saveBlob } from "../lib/api";

/** A decoded code, with where it came from. */
export interface ScanOutcome {
  parsed: ParsedScan;
  from: "camera" | "image";
  /** "Read with your camera", "Read from photo.png"… */
  source: string;
}

const KIND_ICONS: Readonly<Record<ScanKind, TypeIconKind>> = { url: "link", wifi: "wifi", contact: "contact", email: "mail", sms: "sms", phone: "phone", text: "text" };

// Generator form each result can be loaded into
const GENERATOR_LABELS: Readonly<Record<QrTypeId, string>> = {
  url: "Link",
  wifi: "Wi-Fi",
  contact: "Contact",
  email: "Email",
  sms: "SMS",
  phone: "Phone",
  text: "Text",
};

// Only build hrefs from parsed, cleaned values, never from the raw scan
const mailtoHref = ({ to, subject, body }: Pick<ScanEmail, "to" | "subject" | "body">): string => {
  const params: string[] = [];
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body.replace(/\n/g, "\r\n"))}`);
  const recipients = to.map((a) => a.replace(/[?&#%\s]/g, encodeURIComponent)).join(",");
  return `mailto:${recipients}${params.length ? `?${params.join("&")}` : ""}`;
};

interface CopyButtonProps {
  /** Which button shows "Copied" */
  id: string;
  text: string;
  /** What is copied, for messages: "Link" */
  what: string;
  label?: string;
  primary?: boolean;
  /** id of the button that copied last, or "" */
  copied: string;
  onCopy: (id: string, text: string, what: string) => Promise<void>;
}

function CopyButton({ id, text, what, label = `Copy ${what.toLowerCase()}`, primary = false, copied, onCopy }: CopyButtonProps) {
  return (
    <button
      type="button"
      className={`btn ${primary ? "btn-primary" : "btn-secondary"}`}
      onClick={() => void onCopy(id, text, what)}
    >
      {copied === id ? <CheckIcon /> : <CopyIcon />}
      {copied === id ? "Copied" : label}
    </button>
  );
}

function Row({ label, children, mono = false }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={mono ? "mono" : undefined}>{children}</dd>
    </div>
  );
}

// The decoded content of one code, with actions that fit its type.
// Nothing here opens or connects anything without a click.
interface ScanResultProps {
  result: ScanOutcome;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Fill the generator form with the decoded values */
  onLoad: (payload: QrPayload) => void;
  onReset: () => void;
  /** Say something to screen readers */
  onAnnounce: (message: string) => void;
}

export default function ScanResult({ result, headingRef, onLoad, onReset, onAnnounce }: ScanResultProps) {
  const { parsed, source } = result;
  const [copied, setCopied] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(copiedTimer.current);
    },
    []
  );

  const copy = async (key: string, text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      onAnnounce(`${what} copied to the clipboard.`);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => {
        setCopied("");
      }, 2000);
    } catch {
      onAnnounce("Your browser blocked copying. Select the text and copy it instead.");
    }
  };

  const saveContact = () => {
    if (parsed.kind !== "contact") return;
    const text = /^\s*BEGIN:VCARD/i.test(parsed.raw) ? parsed.raw : buildVcard(parsed.generator.values);
    saveBlob(new Blob([text], { type: "text/vcard;charset=utf-8" }), `${slugify(parsed.name || parsed.organization) || "contact"}.vcf`);
    onAnnounce("Contact file downloaded. Open it to add the contact.");
  };

  let details: ReactNode = null;
  let actions: ReactNode = null;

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
                    onClick={() => {
                      setShowPassword((s) => !s);
                    }}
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

    case "text":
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
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            onLoad(parsed.generator);
          }}
        >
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
