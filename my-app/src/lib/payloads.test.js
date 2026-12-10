import { describe, expect, it } from "vitest";
import {
  buildEmail,
  buildPhone,
  buildSms,
  buildText,
  buildVcard,
  buildWifi,
  capacityError,
  escapeVcard,
  escapeWifi,
  isValidEmail,
  isValidPhone,
  normalizePhone,
  toQrByteString,
  validateEmail,
  validatePhone,
  validateSms,
  validateText,
  validateVcard,
  validateWifi,
} from "./payloads.js";
import { initialValues, QR_TYPES, resolvePayload, slugify } from "./qrTypes.js";

describe("Wi-Fi", () => {
  it("escapes every special character", () => {
    expect(escapeWifi('a\\b;c,d:e"f')).toBe('a\\\\b\\;c\\,d\\:e\\"f');
  });

  it("builds a WPA payload", () => {
    expect(buildWifi({ ssid: "Home", password: "secret123", encryption: "WPA" })).toBe(
      "WIFI:T:WPA;S:Home;P:secret123;;"
    );
  });

  it("escapes SSID and password and marks hidden networks", () => {
    expect(buildWifi({ ssid: "Café;Bar", password: "p:w,d", encryption: "WPA", hidden: true })).toBe(
      "WIFI:T:WPA;S:Café\\;Bar;P:p\\:w\\,d;H:true;;"
    );
  });

  it("leaves the password out of open networks", () => {
    expect(buildWifi({ ssid: "Guest", password: "ignored", encryption: "nopass" })).toBe("WIFI:T:nopass;S:Guest;;");
  });

  it("validates SSID and WPA/WEP password lengths", () => {
    expect(validateWifi({ ssid: "", password: "", encryption: "WPA" })).toEqual({
      ssid: expect.any(String),
      password: expect.any(String),
    });
    expect(validateWifi({ ssid: "x".repeat(33), password: "12345678" }).ssid).toMatch(/32 bytes/);
    expect(validateWifi({ ssid: "Home", password: "short" }).password).toMatch(/8 to 63/);
    expect(validateWifi({ ssid: "Home", password: "z".repeat(64) }).password).toBeDefined();
    expect(validateWifi({ ssid: "Home", password: "ab".repeat(32) })).toEqual({});
    expect(validateWifi({ ssid: "Home", password: "12345", encryption: "WEP" })).toEqual({});
    expect(validateWifi({ ssid: "Home", password: "1234", encryption: "WEP" }).password).toBeDefined();
    expect(validateWifi({ ssid: "Home", encryption: "nopass" })).toEqual({});
  });
});

describe("vCard", () => {
  it("escapes text values", () => {
    expect(escapeVcard("a,b;c\\d\r\ne")).toBe("a\\,b\\;c\\\\d\\ne");
  });

  it("builds a vCard 3.0 with CRLF line endings", () => {
    const card = buildVcard({
      firstName: "Ada",
      lastName: "Lovelace",
      organization: "Analytical, Ltd",
      title: "Engineer",
      phone: "+44 (20) 7946-0018",
      email: "ada@example.com",
      website: "example.com",
      address: "12 St James's Square; London",
    });
    expect(card).toBe(
      [
        "BEGIN:VCARD",
        "VERSION:3.0",
        "N:Lovelace;Ada;;;",
        "FN:Ada Lovelace",
        "ORG:Analytical\\, Ltd",
        "TITLE:Engineer",
        "TEL;TYPE=CELL:+442079460018",
        "EMAIL;TYPE=INTERNET:ada@example.com",
        "URL:https://example.com",
        "ADR;TYPE=WORK:;;12 St James's Square\\; London;;;;",
        "END:VCARD",
      ].join("\r\n")
    );
  });

  it("uses the company as the display name when there is no person", () => {
    const card = buildVcard({ organization: "Acme" });
    expect(card).toContain("N:;;;;");
    expect(card).toContain("FN:Acme");
    expect(card).not.toContain("TEL");
  });

  it("requires a name or company and checks optional fields", () => {
    expect(validateVcard({}).firstName).toBeDefined();
    expect(validateVcard({ organization: "Acme" })).toEqual({});
    expect(validateVcard({ lastName: "Doe", email: "nope", phone: "12", website: "not a site" })).toEqual({
      email: expect.any(String),
      phone: expect.any(String),
      website: expect.any(String),
    });
  });
});

describe("Email", () => {
  it("builds a bare mailto", () => {
    expect(buildEmail({ to: " hi@example.com " })).toBe("mailto:hi@example.com");
  });

  it("percent-encodes subject and body with CRLF line breaks", () => {
    expect(buildEmail({ to: "hi@example.com", subject: "Hello & welcome?", body: "Line 1\nLine 2" })).toBe(
      "mailto:hi@example.com?subject=Hello%20%26%20welcome%3F&body=Line%201%0D%0ALine%202"
    );
  });

  it("validates the recipient", () => {
    expect(validateEmail({ to: "" }).to).toBeDefined();
    expect(validateEmail({ to: "a@b" }).to).toBeDefined();
    expect(validateEmail({ to: "a@b.co" })).toEqual({});
    expect(isValidEmail("first.last+tag@sub.example.org")).toBe(true);
    expect(isValidEmail("two@@example.com")).toBe(false);
  });
});

describe("Phone and SMS", () => {
  it("normalizes formatting characters", () => {
    expect(normalizePhone(" +1 (555) 123-4567 ")).toBe("+15551234567");
    expect(normalizePhone("555.123.4567")).toBe("5551234567");
  });

  it("checks digit counts", () => {
    expect(isValidPhone("+1 555 123 4567")).toBe(true);
    expect(isValidPhone("12")).toBe(false);
    expect(isValidPhone("1234567890123456")).toBe(false);
    expect(isValidPhone("call me")).toBe(false);
  });

  it("builds tel: and SMSTO: payloads", () => {
    expect(buildPhone({ phone: "+1 555 123 4567" })).toBe("tel:+15551234567");
    expect(buildSms({ phone: "+1 555 123 4567", message: "Hi: there\r\nbye" })).toBe(
      "SMSTO:+15551234567:Hi: there\nbye"
    );
    expect(buildSms({ phone: "5551234", message: "  " })).toBe("SMSTO:5551234");
  });

  it("validates", () => {
    expect(validatePhone({ phone: "" }).phone).toBeDefined();
    expect(validatePhone({ phone: "+44 20 7946 0018" })).toEqual({});
    expect(validateSms({ phone: "abc" }).phone).toBeDefined();
  });
});

describe("Text", () => {
  it("keeps the text and normalizes line endings", () => {
    expect(buildText({ text: "a\r\nb" })).toBe("a\nb");
    expect(validateText({ text: "   " }).text).toBeDefined();
    expect(validateText({ text: "hi" })).toEqual({});
  });
});

describe("Capacity and encoding", () => {
  it("reports payloads that are too long for the level", () => {
    expect(capacityError("a".repeat(1273), "H")).toBe("");
    expect(capacityError("a".repeat(1274), "H")).toMatch(/1274 of 1273/);
    expect(capacityError("é".repeat(700), "H")).toMatch(/1400 of 1273/);
    expect(capacityError("a".repeat(1300), "H", { hasLogo: true })).toMatch(/remove the logo/);
    expect(capacityError("a".repeat(3000), "L")).toMatch(/Shorten it\.$/);
  });

  it("turns text into a UTF-8 byte string", () => {
    expect(toQrByteString("abc")).toBe("abc");
    expect(toQrByteString("é")).toBe("Ã©");
    expect(toQrByteString("😀")).toBe("ð\u009f\u0098\u0080");
  });
});

describe("Type registry", () => {
  it("has defaults for every type", () => {
    const values = initialValues();
    for (const type of QR_TYPES) expect(values[type.id]).toEqual(type.defaults);
  });

  it("keeps the URL normalization", () => {
    const result = resolvePayload("url", { url: "www.example.com/path" });
    expect(result).toEqual({
      errors: {},
      isValid: true,
      data: "https://www.example.com/path",
      fileName: "qr-example.com",
    });
    expect(resolvePayload("url", { url: "nope" }).isValid).toBe(false);
  });

  it("ignores errors on hidden fields", () => {
    const result = resolvePayload("wifi", { ssid: "Guest", encryption: "nopass", password: "" });
    expect(result.isValid).toBe(true);
    expect(result.data).toBe("WIFI:T:nopass;S:Guest;;");
    expect(result.fileName).toBe("qr-wifi-guest");
  });

  it("slugifies download names", () => {
    expect(slugify("  Ça va, Zoë!  ")).toBe("ca-va-zoe");
    expect(resolvePayload("contact", { firstName: "Ada", lastName: "Lovelace" }).fileName).toBe(
      "qr-contact-ada-lovelace"
    );
  });
});
