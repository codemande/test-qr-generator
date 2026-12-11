// Registry of QR code types: the form fields each one shows, plus how to
// validate its values and turn them into the string the QR code encodes.

import { fileNameFor, normalizeUrl, validateUrlInput } from "./url";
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
} from "./payloads";
import type {
  AllValues,
  ContactValues,
  EmailValues,
  FieldErrors,
  FieldValues,
  PhoneValues,
  QrTypeDef,
  QrTypeId,
  QrTypeView,
  QrValuesMap,
  SmsValues,
  TextField,
  TextValues,
  UrlValues,
  WifiValues,
} from "./models";

// A filesystem-safe slug for download names
export function slugify(value: string, max = 40): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

const named = (prefix: string, value: string): string => {
  const slug = slugify(value);
  return slug ? `qr-${prefix}-${slug}` : `qr-${prefix}`;
};

const PHONE_FIELD: TextField<"phone"> = {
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

const URL_TYPE: QrTypeDef<UrlValues, "url"> = {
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
};

const TEXT_TYPE: QrTypeDef<TextValues, "text"> = {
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
};

const WIFI_TYPE: QrTypeDef<WifiValues, "wifi"> = {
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
};

const CONTACT_TYPE: QrTypeDef<ContactValues, "contact"> = {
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
};

const EMAIL_TYPE: QrTypeDef<EmailValues, "email"> = {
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
};

const SMS_TYPE: QrTypeDef<SmsValues, "sms"> = {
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
};

const PHONE_TYPE: QrTypeDef<PhoneValues, "phone"> = {
  id: "phone",
  label: "Phone",
  icon: "phone",
  fields: [PHONE_FIELD],
  defaults: { phone: "" },
  validate: validatePhone,
  build: buildPhone,
  fileName: () => "qr-phone",
};

/** Every QR type by id. Indexing with a literal id gives that type's exact definition. */
export const QR_TYPE_MAP: { readonly [K in QrTypeId]: QrTypeDef<QrValuesMap[K], K> } = {
  url: URL_TYPE,
  text: TEXT_TYPE,
  wifi: WIFI_TYPE,
  contact: CONTACT_TYPE,
  email: EMAIL_TYPE,
  sms: SMS_TYPE,
  phone: PHONE_TYPE,
};

/** Every QR type in picker order, seen generically. */
export const QR_TYPES: readonly QrTypeView[] = [
  URL_TYPE,
  TEXT_TYPE,
  WIFI_TYPE,
  CONTACT_TYPE,
  EMAIL_TYPE,
  SMS_TYPE,
  PHONE_TYPE,
];

/** The definition of any type, seen generically (for forms, history and restore). */
export const qrTypeView = (typeId: QrTypeId): QrTypeView => QR_TYPE_MAP[typeId];

export function isQrTypeId(value: unknown): value is QrTypeId {
  return typeof value === "string" && Object.hasOwn(QR_TYPE_MAP, value);
}

// DOM id of a form field, shared by the form and the focus-on-error logic
export const fieldId = (prefix: string, typeId: QrTypeId, name: string): string => `${prefix}-${typeId}-${name}`;

export const initialValues = (): AllValues => ({
  url: { ...URL_TYPE.defaults },
  text: { ...TEXT_TYPE.defaults },
  wifi: { ...WIFI_TYPE.defaults },
  contact: { ...CONTACT_TYPE.defaults },
  email: { ...EMAIL_TYPE.defaults },
  sms: { ...SMS_TYPE.defaults },
  phone: { ...PHONE_TYPE.defaults },
});

export interface ResolvedPayload {
  errors: FieldErrors;
  isValid: boolean;
  /** The text to encode, or "" while the form has errors */
  data: string;
  fileName: string;
}

// Validate and build in one step. Hidden fields never report errors.
export function resolvePayload(typeId: QrTypeId, values: Partial<FieldValues>): ResolvedPayload {
  const type = qrTypeView(typeId);
  const v: FieldValues = { ...type.defaults };
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) v[name] = value;
  }
  const visibleNames = new Set(type.fields.filter((f) => !f.visible || f.visible(v)).map((f) => f.name));
  const errors: FieldErrors = Object.fromEntries(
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

/**
 * Replace one type's values in the editor state. The values come from that
 * type's own form or from a sanitized/parsed payload of the same type.
 */
export function withTypeValues(all: AllValues, typeId: QrTypeId, values: FieldValues): AllValues {
  // TypeScript can't tie a runtime type id to its value shape, so this is unchecked:
  // callers pass values that match the type
  return { ...all, [typeId]: values };
}
