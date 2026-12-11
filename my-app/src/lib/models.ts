// Shared data models for QR Studio: what each QR type holds, the design of a
// code, and the shapes passed between the form, history, bulk and scan modes.
// Types only: nothing here exists at runtime.

import type { CornerDotType, CornerSquareType, DotType, ErrorCorrectionLevel } from "qr-code-styling";

// ---------------------------------------------------------------------------
// Content: one value shape per QR type
// ---------------------------------------------------------------------------

// Value shapes are `type` aliases (not interfaces) on purpose: aliases are
// assignable to the generic `FieldValues` record that forms and storage use.

export type UrlValues = { url: string };
export type TextValues = { text: string };

export type WifiEncryption = "WPA" | "WEP" | "nopass";
export type WifiValues = { ssid: string; encryption: WifiEncryption; password: string; hidden: boolean };

export type ContactValues = {
  firstName: string;
  lastName: string;
  organization: string;
  title: string;
  phone: string;
  email: string;
  website: string;
  address: string;
};

export type EmailValues = { to: string; subject: string; body: string };
export type SmsValues = { phone: string; message: string };
export type PhoneValues = { phone: string };

/** Form values of every QR type, keyed by type id. */
export interface QrValuesMap {
  url: UrlValues;
  text: TextValues;
  wifi: WifiValues;
  contact: ContactValues;
  email: EmailValues;
  sms: SmsValues;
  phone: PhoneValues;
}

export type QrTypeId = keyof QrValuesMap;

/** The values of all types at once, as the editor keeps them. */
export type AllValues = { [K in QrTypeId]: QrValuesMap[K] };

/**
 * A QR type together with its values. A discriminated union on `typeId`, so
 * checking the id narrows `values` to that type's fields.
 */
export type QrPayload = { [K in QrTypeId]: { typeId: K; values: QrValuesMap[K] } }[QrTypeId];

/** Like QrPayload, with any field allowed to be missing (filled from defaults). */
export type PartialQrPayload = { [K in QrTypeId]: { typeId: K; values: Partial<QrValuesMap[K]> } }[QrTypeId];

/** A form value: text fields hold strings, checkboxes hold booleans. */
export type FieldValue = string | boolean;

/** Any type's values seen generically, by field name. */
export type FieldValues = Record<string, FieldValue>;

/** Error message per field name. A field with no entry is valid. */
export type FieldErrors<V = FieldValues> = Partial<Record<keyof V & string, string>>;

/** Glyph shown for a QR type in pickers, history and scan results. */
export type TypeIconKind = "link" | "text" | "wifi" | "contact" | "mail" | "sms" | "phone";

// ---------------------------------------------------------------------------
// Form fields: a discriminated union on `kind`
// ---------------------------------------------------------------------------

// Fields are generic over their name only (not the whole values type), so a
// type's fields stay assignable to the generic `FieldDef` used by the form.
interface FieldBase<Name extends string> {
  /** Key in the type's values */
  name: Name;
  label: string;
  hint?: string | undefined;
  required?: boolean;
  /** Half width on wide screens */
  half?: boolean;
  autoComplete?: string;
  placeholder?: string;
  /** Hide the field (and its errors) unless this returns true */
  visible?(values: FieldValues): boolean;
}

/** Single-line input. `password` adds a show/hide button. */
export interface TextField<Name extends string = string> extends FieldBase<Name> {
  kind: "text" | "password";
  type?: "text" | "email" | "tel";
  inputMode?: "text" | "email" | "tel" | "url";
  /** Icon inside the input */
  adornment?: "link";
}

export interface TextareaField<Name extends string = string> extends FieldBase<Name> {
  kind: "textarea";
  rows?: number;
}

export interface SelectField<Name extends string = string> extends FieldBase<Name> {
  kind: "select";
  options: readonly Option[];
}

export interface CheckboxField<Name extends string = string> extends FieldBase<Name> {
  kind: "checkbox";
}

export type FieldDef<Name extends string = string> =
  | TextField<Name>
  | TextareaField<Name>
  | SelectField<Name>
  | CheckboxField<Name>;

/**
 * One QR type: its form, defaults, validation and how it becomes QR text.
 * The functions use method syntax so a QrTypeDef<WifiValues> can also be used
 * where code handles every type alike (QrTypeView), such as the form renderer.
 */
export interface QrTypeDef<V extends FieldValues, Id extends QrTypeId = QrTypeId> {
  id: Id;
  label: string;
  icon: TypeIconKind;
  fields: readonly FieldDef<keyof V & string>[];
  defaults: V;
  /** Shown above the fields */
  note?: string;
  validate(values: V): FieldErrors<V>;
  /** The text the QR code encodes */
  build(values: V): string;
  /** Download name without extension */
  fileName(values: V): string;
}

/** Any QR type, seen by code that treats every type the same way. Every QrTypeDef fits it. */
export interface QrTypeView {
  id: QrTypeId;
  label: string;
  icon: TypeIconKind;
  fields: readonly FieldDef[];
  defaults: FieldValues;
  note?: string;
  validate(values: FieldValues): FieldErrors;
  build(values: FieldValues): string;
  fileName(values: FieldValues): string;
}

// ---------------------------------------------------------------------------
// Design
// ---------------------------------------------------------------------------

export type EcLevel = ErrorCorrectionLevel;
export type DotStyle = Extract<DotType, "square" | "rounded" | "extra-rounded" | "dots" | "classy" | "classy-rounded">;
export type CornerFrameStyle = Extract<CornerSquareType, "square" | "extra-rounded" | "dot">;
export type CornerCenterStyle = Extract<CornerDotType, "square" | "dot">;

/** Everything about how a code looks. Colors are flat hex values: no gradients. */
export interface QrStyle {
  dotType: DotStyle;
  cornerFrameType: CornerFrameStyle;
  cornerCenterType: CornerCenterStyle;
  /** Foreground (dots) color, "#rrggbb" */
  fg: string;
  /** Background color, "#rrggbb" */
  bg: string;
  ecLevel: EcLevel;
  /** Quiet zone in preview pixels */
  margin: number;
  /** Center logo as a data URL, or "" for none */
  logo: string;
  /** Logo size as a share of the code's width */
  logoSize: number;
  logoClearBackground: boolean;
}

/** A labelled choice in a select or a row of tiles. */
export interface Option<T extends string = string> {
  value: T;
  label: string;
}

/** Result of a user-facing operation that can show a message. */
export type NoticeTone = "success" | "error" | "info";
export interface Notice {
  tone: NoticeTone;
  text: string;
}
