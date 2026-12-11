import { describe, expect, it } from "vitest";
import {
  cleanPhone,
  decodeQuotedPrintable,
  inspectUrl,
  otherScheme,
  parseScan,
  safeDecode,
  splitFields,
  type ParsedScan,
  type ScanKind,
} from "./scanParse";
import type { WifiValues } from "./models";
import { buildEmail, buildPhone, buildSms, buildVcard, buildWifi } from "./payloads";
import { QR_TYPE_MAP, resolvePayload } from "./qrTypes";

// Parse and check the kind, narrowing the result so its fields can be read
function scanAs<K extends ScanKind>(raw: string, kind: K): Extract<ParsedScan, { kind: K }> {
  const r = parseScan(raw);
  expect(r.kind).toBe(kind);
  if (r.kind !== kind) throw new Error(`Expected a ${kind} result, got ${r.kind}`);
  return r as Extract<ParsedScan, { kind: K }>;
}

// inspectUrl for input that must be a link
function link(raw: string) {
  const r = inspectUrl(raw);
  if (!r) throw new Error(`Expected ${raw} to be a link`);
  return r;
}

describe("links", () => {
  it("recognises http and https links", () => {
    const r = scanAs("https://example.com/menu?table=4", "url");
    expect(r.host).toBe("example.com");
    expect(r.href).toBe("https://example.com/menu?table=4");
    expect(r.warnings).toEqual([]);
    expect(r.generator).toEqual({ typeId: "url", values: { url: "https://example.com/menu?table=4" } });
  });

  it("trims whitespace and a byte-order mark", () => {
    expect(parseScan("\uFEFF  https://example.com  \n").kind).toBe("url");
  });

  it("warns about plain http, user names before @ and punycode hosts", () => {
    expect(link("http://example.com").warnings).toEqual(["insecure"]);
    const disguised = link("https://paypal.com@evil.example/login");
    expect(disguised.host).toBe("evil.example");
    expect(disguised.warnings).toContain("credentials");
    expect(link("https://xn--pypal-4ve.com").warnings).toContain("punycode");
    // A Unicode host is converted to punycode by the URL parser, so it is flagged too
    expect(link("https://pаypal.com").warnings).toContain("punycode");
  });

  it("never treats other schemes as links", () => {
    for (const raw of ["javascript:alert(1)", "data:text/html,<script>x</script>", "file:///etc/passwd", "ftp://example.com/a"]) {
      const r = parseScan(raw);
      expect(r.kind).toBe("text");
      expect(r).not.toHaveProperty("href");
    }
    expect(scanAs("JavaScript:alert(1)", "text").scheme).toBe("javascript");
    expect(scanAs("ftp://example.com", "text").scheme).toBe("ftp");
    expect(otherScheme("Note: buy milk")).toBe("");
  });

  it("does not accept links with spaces or without a host", () => {
    expect(inspectUrl("https://exa mple.com")).toBeNull();
    expect(inspectUrl("https://")).toBeNull();
    expect(inspectUrl("example.com")).toBeNull();
  });
});

describe("Wi-Fi", () => {
  it("reads a WPA network in any field order", () => {
    const r = parseScan("WIFI:S:Home;T:WPA2;P:secret123;H:true;;");
    expect(r).toMatchObject({
      kind: "wifi",
      ssid: "Home",
      password: "secret123",
      security: "WPA2",
      encryption: "WPA",
      hidden: true,
    });
    expect(r.generator).toEqual({
      typeId: "wifi",
      values: { ssid: "Home", encryption: "WPA", password: "secret123", hidden: true },
    });
  });

  it("unescapes special characters", () => {
    const r = scanAs('WIFI:T:WPA;S:Café\\;Bar;P:p\\:w\\,d\\\\\\";;', "wifi");
    expect(r.ssid).toBe("Café;Bar");
    expect(r.password).toBe('p:w,d\\"');
  });

  it("strips quotes used to mark hex-looking values", () => {
    expect(scanAs('WIFI:T:WPA;S:"ABCDEF12";P:"0123456789";;', "wifi").ssid).toBe("ABCDEF12");
  });

  it("handles open and WEP networks, and a missing type", () => {
    expect(parseScan("WIFI:T:nopass;S:Guest;;")).toMatchObject({ encryption: "nopass", password: "" });
    expect(parseScan("WIFI:S:Guest;;")).toMatchObject({ encryption: "nopass", security: "None (open network)" });
    expect(scanAs("WIFI:S:Lab;P:12345678;;", "wifi").encryption).toBe("WPA");
    expect(parseScan("wifi:T:WEP;S:Old;P:abcde;;")).toMatchObject({ encryption: "WEP", security: "WEP" });
  });

  it("falls back to text without a network name", () => {
    expect(parseScan("WIFI:T:WPA;P:secret;;").kind).toBe("text");
  });

  it("round-trips what the generator builds", () => {
    const values: WifiValues = { ssid: 'My "Net";1', encryption: "WPA", password: "a;b:c,d\\e", hidden: true };
    expect(parseScan(buildWifi(values)).generator.values).toEqual(values);
  });
});

describe("contacts", () => {
  it("reads a vCard 3.0", () => {
    const vcard = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "N:Doe;Jane;;;",
      "FN:Jane Doe",
      "ORG:Acme\\, Inc.;Research",
      "TITLE:Engineer",
      "TEL;TYPE=CELL:+1 555 123 4567",
      "TEL;TYPE=WORK:+1 555 000 0000",
      "item1.EMAIL;TYPE=INTERNET:jane@example.com",
      "URL:https://example.com",
      "ADR;TYPE=WORK:;;1 Main St\\nSuite 2;Springfield;IL;62701;USA",
      "END:VCARD",
    ].join("\r\n");
    const r = parseScan(vcard);
    expect(r).toMatchObject({
      kind: "contact",
      name: "Jane Doe",
      organization: "Acme, Inc. Research",
      title: "Engineer",
      phones: ["+1 555 123 4567", "+1 555 000 0000"],
      emails: ["jane@example.com"],
      urls: ["https://example.com"],
      addresses: ["1 Main St, Suite 2, Springfield, IL, 62701, USA"],
    });
    expect(r.generator.values).toMatchObject({ firstName: "Jane", lastName: "Doe", phone: "+1 555 123 4567" });
  });

  it("unfolds long lines and decodes quoted-printable vCard 2.1", () => {
    const vcard = "BEGIN:VCARD\nVERSION:2.1\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BCller;J=\n=C3=BCrgen\nNOTE:a long\n  line\nEND:VCARD";
    const r = scanAs(vcard, "contact");
    expect(r.name).toBe("Jürgen Müller");
    expect(decodeQuotedPrintable("caf=C3=A9")).toBe("café");
  });

  it("splits a formatted name when there is no N property", () => {
    const r = parseScan("BEGIN:VCARD\nVERSION:4.0\nFN:Ada King Lovelace\nTEL:tel:+44 20 7946 0000\nEND:VCARD");
    expect(r.generator.values).toMatchObject({ firstName: "Ada King", lastName: "Lovelace", phone: "+44 20 7946 0000" });
  });

  it("reads MECARD", () => {
    const r = scanAs("MECARD:N:Doe,John;TEL:+15551234567;EMAIL:john@example.com;URL:example.com;ADR:1 Main St,Town;;", "contact");
    expect(r).toMatchObject({ kind: "contact", name: "John Doe", phones: ["+15551234567"], emails: ["john@example.com"] });
    expect(r.addresses).toEqual(["1 Main St, Town"]);
  });

  it("round-trips what the generator builds", () => {
    const values = {
      firstName: "Zoë",
      lastName: "O'Brien",
      organization: "Fish; Chips, Ltd",
      title: "Chef",
      phone: "+353123456789",
      email: "zoe@example.com",
      website: "https://example.com",
      address: "1 Quay St, Galway",
    };
    expect(parseScan(buildVcard(values)).generator.values).toEqual(values);
  });

  it("falls back to text for an empty card", () => {
    expect(parseScan("BEGIN:VCARD\nVERSION:3.0\nEND:VCARD").kind).toBe("text");
  });
});

describe("email", () => {
  it("reads mailto with subject and body, keeping + literal", () => {
    const r = parseScan("mailto:a@example.com,b@example.com?subject=Hi%20there&body=1+1%0D%0A=2&cc=c@example.com");
    expect(r).toMatchObject({
      kind: "email",
      to: ["a@example.com", "b@example.com"],
      cc: ["c@example.com"],
      subject: "Hi there",
      body: "1+1\n=2",
    });
    expect(r.generator.values).toEqual({ to: "a@example.com", subject: "Hi there", body: "1+1\n=2" });
  });

  it("survives malformed escapes", () => {
    expect(scanAs("mailto:x@example.com?subject=100%", "email").subject).toBe("100%");
    expect(safeDecode("%E0%A4%A")).toBe("%E0%A4%A");
  });

  it("reads MATMSG", () => {
    expect(parseScan("MATMSG:TO:a@example.com;SUB:Order;BODY:Hello\\; world;;")).toMatchObject({
      kind: "email",
      to: ["a@example.com"],
      subject: "Order",
      body: "Hello; world",
    });
  });

  it("round-trips what the generator builds", () => {
    const values = { to: "team@example.com", subject: "Q&A: 50% off?", body: "Line 1\nLine 2 + more" };
    expect(parseScan(buildEmail(values)).generator.values).toEqual(values);
  });
});

describe("phone and SMS", () => {
  it("reads tel: links without their parameters", () => {
    expect(parseScan("tel:+1-555-123-4567;ext=12")).toMatchObject({ kind: "phone", number: "+1-555-123-4567" });
    expect(parseScan(buildPhone({ phone: "+1 555 123 4567" })).generator.values).toEqual({ phone: "+15551234567" });
    expect(parseScan("tel:").kind).toBe("text");
  });

  it("reads SMSTO, keeping colons in the message", () => {
    expect(parseScan("SMSTO:+15551234567:Meet at 10:30")).toMatchObject({
      kind: "sms",
      number: "+15551234567",
      message: "Meet at 10:30",
    });
    expect(parseScan(buildSms({ phone: "+1 555 123 4567", message: "Hi\nthere" })).generator.values).toEqual({
      phone: "+15551234567",
      message: "Hi\nthere",
    });
  });

  it("reads sms: with a body parameter or a colon", () => {
    expect(parseScan("sms:+15551234567;?body=Hello%20you")).toMatchObject({ number: "+15551234567", message: "Hello you" });
    expect(parseScan("sms:5551234567:Hey")).toMatchObject({ number: "5551234567", message: "Hey" });
    expect(parseScan("sms:5551234567")).toMatchObject({ kind: "sms", message: "" });
  });

  it("cleans numbers for dialing", () => {
    expect(cleanPhone(" +1 (555) 123-4567 ")).toBe("+15551234567");
    expect(cleanPhone("*#06#")).toBe("*#06#");
  });
});

describe("plain text and helpers", () => {
  it("keeps text as is, including line breaks", () => {
    const r = parseScan("Table 4\nPassword: ask staff");
    expect(r).toMatchObject({ kind: "text", raw: "Table 4\nPassword: ask staff", scheme: "" });
    expect(r.generator).toEqual({ typeId: "text", values: { text: "Table 4\nPassword: ask staff" } });
  });

  it("handles empty input", () => {
    expect(parseScan("").kind).toBe("text");
    expect(parseScan(null).raw).toBe("");
  });

  it("splits fields on unescaped semicolons only", () => {
    expect(splitFields("S:a\\;b;P:c;;")).toEqual([
      { key: "S", value: "a;b", raw: "a\\;b" },
      { key: "P", value: "c", raw: "c" },
    ]);
  });

  it("gives the generator values every form accepts", () => {
    const samples = [
      "https://example.com",
      "WIFI:T:WPA;S:Home;P:secret123;;",
      "BEGIN:VCARD\nVERSION:3.0\nN:Doe;Jane;;;\nFN:Jane Doe\nEND:VCARD",
      "mailto:a@example.com?subject=Hi",
      "SMSTO:+15551234567:Hi",
      "tel:+15551234567",
      "hello",
    ];
    for (const raw of samples) {
      const { typeId, values } = parseScan(raw).generator;
      const type = QR_TYPE_MAP[typeId];
      expect(Object.keys(values).every((k) => k in type.defaults)).toBe(true);
      expect(resolvePayload(typeId, values).isValid).toBe(true);
    }
  });
});
