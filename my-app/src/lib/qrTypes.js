// Registry of QR code types: the form fields each one shows, plus how to
// validate its values and turn them into the string the QR code encodes.

import { fileNameFor, normalizeUrl, validateUrlInput } from "./url.js";
import {
  buildEmail,
  buildPhone,
  buildSms,
  buildText,
  buildVcard,
  buildWifi,
  validateEmail,
  validatePhone,
  validateSms,
  validateText,
  validateVcard,
  validateWifi,
  WIFI_ENCRYPTIONS,
} from "./payloads.js";

// A filesystem-safe slug for download names
export function slugify(value, max = 40) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

const named = (prefix, value) => {
  const slug = slugify(value);
  return slug ? `qr-${prefix}-${slug}` : `qr-${prefix}`;
};

const PHONE_FIELD = {
  name: "phone",
  label: "Phone number",
  kind: "text",
  type: "tel",
  inputMode: "tel",
  autoComplete: "tel",
  placeholder: "+1 555 123 4567",
  hint: "Include the country code so it works abroad.",
  required: true,
};

export const QR_TYPES = [
  {
    id: "url",
    label: "Link",
    icon: "link",
    fields: [
      {
        name: "url",
        label: "Website URL",
        kind: "text",
        inputMode: "url",
        autoComplete: "url",
        placeholder: "example.com",
        hint: "We add https:// for you if it's missing.",
        adornment: "link",
        required: true,
      },
    ],
    defaults: { url: "" },
    // Same rules and messages as before multi-type support
    validate: ({ url }) => {
      const error = validateUrlInput(url);
      return error ? { url: error } : {};
    },
    build: ({ url }) => normalizeUrl(url),
    fileName: ({ url }) => fileNameFor(normalizeUrl(url)),
  },
  {
    id: "text",
    label: "Text",
    icon: "text",
    fields: [
      {
        name: "text",
        label: "Text",
        kind: "textarea",
        rows: 4,
        placeholder: "Any message, code or note",
        hint: "Scanners show this text as is.",
        required: true,
      },
    ],
    defaults: { text: "" },
    validate: validateText,
    build: buildText,
    fileName: () => "qr-text",
  },
  {
    id: "wifi",
    label: "Wi-Fi",
    icon: "wifi",
    fields: [
      {
        name: "ssid",
        label: "Network name (SSID)",
        kind: "text",
        autoComplete: "off",
        placeholder: "Office Guest",
        required: true,
      },
      {
        name: "encryption",
        label: "Security",
        kind: "select",
        options: WIFI_ENCRYPTIONS,
      },
      {
        name: "password",
        label: "Password",
        kind: "password",
        autoComplete: "off",
        required: true,
        visible: (v) => v.encryption !== "nopass",
      },
      {
        name: "hidden",
        label: "Hidden network",
        kind: "checkbox",
      },
    ],
    defaults: { ssid: "", encryption: "WPA", password: "", hidden: false },
    validate: validateWifi,
    build: buildWifi,
    fileName: ({ ssid }) => named("wifi", ssid),
  },
  {
    id: "contact",
    label: "Contact",
    icon: "contact",
    fields: [
      { name: "firstName", label: "First name", kind: "text", autoComplete: "given-name", half: true },
      { name: "lastName", label: "Last name", kind: "text", autoComplete: "family-name", half: true },
      { name: "organization", label: "Company", kind: "text", autoComplete: "organization", half: true },
      { name: "title", label: "Job title", kind: "text", autoComplete: "organization-title", half: true },
      { ...PHONE_FIELD, required: false, hint: undefined, half: true },
      {
        name: "email",
        label: "Email",
        kind: "text",
        type: "email",
        inputMode: "email",
        autoComplete: "email",
        placeholder: "name@example.com",
        half: true,
      },
      {
        name: "website",
        label: "Website",
        kind: "text",
        inputMode: "url",
        autoComplete: "url",
        placeholder: "example.com",
      },
      {
        name: "address",
        label: "Address",
        kind: "textarea",
        rows: 2,
        autoComplete: "street-address",
        placeholder: "Street, city, postal code, country",
      },
    ],
    defaults: {
      firstName: "",
      lastName: "",
      organization: "",
      title: "",
      phone: "",
      email: "",
      website: "",
      address: "",
    },
    note: "Add a name or a company. Everything else is optional.",
    validate: validateVcard,
    build: buildVcard,
    fileName: (v) => named("contact", [v.firstName, v.lastName].join(" ").trim() || v.organization),
  },
  {
    id: "email",
    label: "Email",
    icon: "mail",
    fields: [
      {
        name: "to",
        label: "To",
        kind: "text",
        type: "email",
        inputMode: "email",
        autoComplete: "email",
        placeholder: "name@example.com",
        required: true,
      },
      { name: "subject", label: "Subject", kind: "text", autoComplete: "off" },
      { name: "body", label: "Message", kind: "textarea", rows: 4 },
    ],
    defaults: { to: "", subject: "", body: "" },
    validate: validateEmail,
    build: buildEmail,
    fileName: () => "qr-email",
  },
  {
    id: "sms",
    label: "SMS",
    icon: "sms",
    fields: [
      PHONE_FIELD,
      { name: "message", label: "Message", kind: "textarea", rows: 3, hint: "Optional. Pre-fills the text." },
    ],
    defaults: { phone: "", message: "" },
    validate: validateSms,
    build: buildSms,
    fileName: () => "qr-sms",
  },
  {
    id: "phone",
    label: "Phone",
    icon: "phone",
    fields: [PHONE_FIELD],
    defaults: { phone: "" },
    validate: validatePhone,
    build: buildPhone,
    fileName: () => "qr-phone",
  },
];

// DOM id of a form field, shared by the form and the focus-on-error logic
export const fieldId = (prefix, typeId, name) => `${prefix}-${typeId}-${name}`;

export const QR_TYPE_MAP = Object.fromEntries(QR_TYPES.map((t) => [t.id, t]));

export const initialValues = () => Object.fromEntries(QR_TYPES.map((t) => [t.id, { ...t.defaults }]));

// Validate and build in one step. Hidden fields never report errors.
export function resolvePayload(typeId, values) {
  const type = QR_TYPE_MAP[typeId];
  const v = { ...type.defaults, ...values };
  const visibleNames = new Set(type.fields.filter((f) => !f.visible || f.visible(v)).map((f) => f.name));
  const errors = Object.fromEntries(
    Object.entries(type.validate(v)).filter(([name]) => visibleNames.has(name))
  );
  const isValid = Object.keys(errors).length === 0;
  return {
    errors,
    isValid,
    data: isValid ? type.build(v) : "",
    fileName: isValid ? type.fileName(v) : "qr-code",
  };
}
