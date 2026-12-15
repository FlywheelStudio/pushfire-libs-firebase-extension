import { expect } from "chai";
import { FirestoreParser } from "../src/services/firestore/parser";

describe("FirestoreParser", () => {
  const parser = new FirestoreParser();

  it("parses every raw Firestore value type", () => {
    const parsed = parser.parseDocument({
      fields: {
        s: { stringValue: "text" },
        i: { integerValue: "42" },
        d: { doubleValue: "3.5" },
        b: { booleanValue: false },
        t: { timestampValue: "2026-12-15T10:00:00.000Z" },
        n: { nullValue: null },
        a: { arrayValue: { values: [{ stringValue: "x" }, { integerValue: "1" }] } },
        e: { arrayValue: {} },
        m: {
          mapValue: {
            fields: { inner: { mapValue: { fields: { leaf: { stringValue: "y" } } } } },
          },
        },
      },
    });
    expect(parsed).to.deep.equal({
      s: "text",
      i: "42",
      d: "3.5",
      b: false,
      t: new Date("2026-12-15T10:00:00.000Z"),
      n: null,
      a: ["x", "1"],
      e: [],
      m: { inner: { leaf: "y" } },
    });
  });

  it("keeps an empty string and false (not treated as missing)", () => {
    expect(
      parser.parseDocument({ fields: { s: { stringValue: "" }, b: { booleanValue: false } } })
    ).to.deep.equal({ s: "", b: false });
  });

  it("returns an empty object for a document without fields", () => {
    expect(parser.parseDocument({})).to.deep.equal({});
    expect(parser.parseDocument(undefined as never)).to.deep.equal({});
  });

  it("recognises a raw event only when value has fields", () => {
    expect(parser.isRawEvent({ value: { fields: {} } })).to.equal(true);
    expect(parser.isRawEvent({ value: {} })).to.equal(false);
    expect(parser.isRawEvent({ data: {} })).to.equal(false);
    expect(parser.isRawEvent(null)).to.equal(false);
    expect(parser.isRawEvent("x")).to.equal(false);
  });
});
