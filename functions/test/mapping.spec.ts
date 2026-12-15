import { expect } from "chai";
import { FirestoreMapper } from "../src/services/firestore/mapping";
import { SubscriberMappingConfiguration } from "../src/types/firestore.types";
import { captureConsole, MAPPING, userDoc } from "./helpers";

const text = (sourceName: string, targetName: string, fallbackValue?: string) => ({
  sourceName,
  targetName,
  type: "text" as const,
  ...(fallbackValue !== undefined ? { fallbackValue } : {}),
});

function config(
  metadataFields: unknown[] = [],
  overrides: Partial<Record<keyof SubscriberMappingConfiguration, unknown>> = {}
): SubscriberMappingConfiguration {
  return {
    externalId: text("uid", "externalId"),
    name: text("displayName", "name"),
    email: text("email", "email"),
    phone: text("phoneNumber", "phone"),
    metadata: { targetName: "metadata", type: "jsonb", fields: metadataFields },
    ...overrides,
  } as SubscriberMappingConfiguration;
}

describe("FirestoreMapper", () => {
  const mapper = new FirestoreMapper();
  let logs: ReturnType<typeof captureConsole>;
  beforeEach(() => {
    logs = captureConsole();
  });
  afterEach(() => logs.restore());

  describe("parseConfiguration", () => {
    it("parses the Schema Builder JSON", () => {
      expect(mapper.parseConfiguration(MAPPING)).to.deep.equal(JSON.parse(MAPPING));
    });

    it("rejects invalid JSON", () => {
      expect(() => mapper.parseConfiguration("{not json")).to.throw(
        /^Invalid JSON configuration: /
      );
    });

    it("rejects an empty string", () => {
      expect(() => mapper.parseConfiguration("")).to.throw(/Invalid JSON configuration/);
    });

    for (const field of ["externalId", "name", "email", "phone", "metadata"]) {
      it(`rejects a configuration without ${field}`, () => {
        const parsed = JSON.parse(MAPPING);
        delete parsed[field];
        expect(() => mapper.parseConfiguration(JSON.stringify(parsed))).to.throw(
          "Invalid configuration: missing required fields (externalId, name, email, phone, metadata)"
        );
      });
    }

    it("rejects JSON that is not an object", () => {
      expect(() => mapper.parseConfiguration("null")).to.throw();
      expect(() => mapper.parseConfiguration("[]")).to.throw(/missing required fields/);
    });
  });

  describe("mapSubscriberData", () => {
    it("maps top-level fields and a dot-notation metadata field; id is always null", () => {
      expect(
        mapper.mapSubscriberData(userDoc(), mapper.parseConfiguration(MAPPING))
      ).to.deep.equal({
        id: null,
        externalId: "user_42",
        name: "Jane Piiperson",
        email: "jane.pii@example.com",
        phone: "+15550001111",
        metadata: { country: "Wakanda-Secret" },
      });
    });

    it("reads deeply nested paths and nested jsonb groups from the document root", () => {
      const doc = { uid: "u", a: { b: { c: "deep" } }, plan: { tier: "pro", seats: 3 } };
      const result = mapper.mapSubscriberData(
        doc,
        config([
          text("a.b.c", "deep"),
          {
            targetName: "plan",
            type: "jsonb",
            fields: [
              text("plan.tier", "tier"),
              { sourceName: "plan.seats", targetName: "seats", type: "number" },
            ],
          },
        ])
      );
      expect(result.metadata).to.deep.equal({
        deep: "deep",
        plan: { tier: "pro", seats: 3 },
      });
    });

    it("maps a missing field to null", () => {
      const result = mapper.mapSubscriberData(
        { uid: "u" },
        config([text("profile.country", "country")])
      );
      expect(result).to.deep.equal({
        id: null,
        externalId: "u",
        name: null,
        email: null,
        phone: null,
        metadata: { country: null },
      });
    });

    it("maps a path through a non-object to null", () => {
      const result = mapper.mapSubscriberData(
        { uid: "u", profile: "flat" },
        config([text("profile.country", "country")])
      );
      expect(result.metadata).to.deep.equal({ country: null });
    });

    it("uses fallbackValue for missing or null fields only", () => {
      const cfg = config(
        [
          { sourceName: "score", targetName: "score", type: "number", fallbackValue: 0 },
          { sourceName: "vip", targetName: "vip", type: "boolean", fallbackValue: false },
        ],
        { name: text("displayName", "name", "Anonymous") }
      );
      expect(mapper.mapSubscriberData({ uid: "u", displayName: null }, cfg)).to.include({
        name: "Anonymous",
      });
      expect(mapper.mapSubscriberData({ uid: "u" }, cfg).metadata).to.deep.equal({
        score: 0,
        vip: false,
      });
      expect(
        mapper.mapSubscriberData({ uid: "u", displayName: "Real", score: 7, vip: true }, cfg)
      ).to.deep.include({ name: "Real", metadata: { score: 7, vip: true } });
    });

    it("does not use fallbackValue for an empty string or zero", () => {
      const cfg = config(
        [{ sourceName: "score", targetName: "score", type: "number", fallbackValue: 9 }],
        { name: text("displayName", "name", "Anonymous") }
      );
      const result = mapper.mapSubscriberData({ uid: "u", displayName: "", score: 0 }, cfg);
      expect(result.name).to.equal("");
      expect(result.metadata).to.deep.equal({ score: 0 });
    });

    describe("type conversion", () => {
      const convert = (type: string, value: unknown) =>
        mapper.mapSubscriberData(
          { uid: "u", v: value },
          config([{ sourceName: "v", targetName: "v", type }])
        ).metadata.v;

      it("text: converts numbers and booleans to strings", () => {
        expect(convert("text", 42)).to.equal("42");
        expect(convert("text", "42")).to.equal("42");
        expect(convert("text", true)).to.equal("true");
      });

      it("number: keeps numbers, parses numeric strings (raw event integers and doubles)", () => {
        expect(convert("number", 7)).to.equal(7);
        expect(convert("number", "42")).to.equal(42);
        expect(convert("number", "3.5")).to.equal(3.5);
        expect(convert("number", "-1")).to.equal(-1);
      });

      it("number: maps a non-numeric string to null", () => {
        expect(convert("number", "abc")).to.equal(null);
      });

      it("number: maps an empty or blank string to null, not 0", () => {
        expect(convert("number", "")).to.equal(null);
        expect(convert("number", "  ")).to.equal(null);
      });

      it("boolean: keeps booleans and reads true/1/yes as true", () => {
        expect(convert("boolean", true)).to.equal(true);
        expect(convert("boolean", false)).to.equal(false);
        for (const value of ["true", "TRUE", " yes ", "1"]) {
          expect(convert("boolean", value), value).to.equal(true);
        }
        for (const value of ["false", "0", "no", ""]) {
          expect(convert("boolean", value), value).to.equal(false);
        }
        expect(convert("boolean", 1)).to.equal(true);
        expect(convert("boolean", 0)).to.equal(false);
      });
    });
  });

  describe("mapExternalId", () => {
    const cfg = config();

    it("returns the same value that mapSubscriberData sends", () => {
      for (const uid of ["user_42", 123, "123", true, "Zoë-東京"]) {
        const doc = { uid };
        expect(mapper.mapExternalId(doc, cfg), String(uid)).to.equal(
          mapper.mapSubscriberData(doc, cfg).externalId
        );
      }
    });

    it("reads a nested external ID path", () => {
      expect(
        mapper.mapExternalId(
          { account: { id: "acc_1" } },
          config([], { externalId: text("account.id", "externalId") })
        )
      ).to.equal("acc_1");
    });

    it("returns null for a missing, null, empty or non-scalar value", () => {
      for (const doc of [{}, { uid: null }, { uid: "" }, { uid: { a: 1 } }, { uid: [1] }]) {
        expect(mapper.mapExternalId(doc, cfg), JSON.stringify(doc)).to.equal(null);
      }
    });

    it("ignores fallbackValue", () => {
      expect(
        mapper.mapExternalId({}, config([], { externalId: text("uid", "externalId", "same") }))
      ).to.equal(null);
    });
  });
});
