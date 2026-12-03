import { expect } from "chai";
import {
  handleSubscriberUpdate,
  stableStringify,
  UNCHANGED_MESSAGE,
} from "../src/handlers/update-subscriber";
import { PushfireClient } from "../src/services/pushfire/client";
import { SubscriberUpdateRequest } from "../src/types/pushfire.types";
import { captureConsole, MAPPING, PII, userDoc } from "./helpers";

const ENV = {
  PUSHFIRE_MATCHING_COLLECTION: "users",
  PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION: MAPPING,
};

/** A 2nd-gen style event with before/after snapshots. */
function cloudEvent(
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown> | undefined
) {
  const snap = (data: Record<string, unknown> | undefined) => ({
    exists: data !== undefined,
    data: () => data,
  });
  return {
    params: { documentId: "doc-abc" },
    data: { before: snap(before), after: snap(after) },
  };
}

/** Converts plain data to the raw Firestore field format. */
function rawFields(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === "string") out[key] = { stringValue: value };
    else if (typeof value === "number") out[key] = { integerValue: String(value) };
    else if (value && typeof value === "object") {
      out[key] = { mapValue: { fields: rawFields(value as Record<string, unknown>) } };
    }
  }
  return out;
}

/** A raw Firestore event (value / oldValue), the 1st-gen shape. */
function rawEvent(
  before: Record<string, unknown>,
  after: Record<string, unknown>
) {
  const name = "projects/p/databases/(default)/documents/users/doc-raw";
  return {
    value: { name, fields: rawFields(after) },
    oldValue: { name, fields: rawFields(before) },
  };
}

function fakeClient() {
  const calls: SubscriberUpdateRequest[] = [];
  return {
    calls,
    createClient: () => ({
      updateSubscriber: async (payload: SubscriberUpdateRequest) => {
        calls.push(payload);
        return { message: "ok" };
      },
    }),
  };
}

describe("updateSubscriber trigger", () => {
  let logs: ReturnType<typeof captureConsole>;
  beforeEach(() => {
    logs = captureConsole();
  });
  afterEach(() => logs.restore());

  describe("skip when the mapped data did not change", () => {
    it("skips the API call when only an unmapped field changed (CloudEvent)", async () => {
      const client = fakeClient();
      const result = await handleSubscriberUpdate(
        cloudEvent(userDoc({ lastSeen: 1 }), userDoc({ lastSeen: 2 })),
        { env: ENV, createClient: client.createClient }
      );
      expect(client.calls).to.have.length(0);
      expect(result).to.deep.equal({
        success: true,
        result: { message: UNCHANGED_MESSAGE },
      });
    });

    it("skips the API call when only an unmapped field changed (raw event)", async () => {
      const client = fakeClient();
      const result = await handleSubscriberUpdate(
        rawEvent(userDoc({ lastSeen: 1 }), userDoc({ lastSeen: 2 })),
        { env: ENV, createClient: client.createClient }
      );
      expect(client.calls).to.have.length(0);
      expect(result.result?.message).to.equal(UNCHANGED_MESSAGE);
    });

    it("calls the API when a mapped field changed (CloudEvent)", async () => {
      const client = fakeClient();
      const result = await handleSubscriberUpdate(
        cloudEvent(userDoc(), userDoc({ email: "new@example.com" })),
        { env: ENV, createClient: client.createClient }
      );
      expect(result.success).to.equal(true);
      expect(client.calls).to.have.length(1);
      expect(client.calls[0].data.email).to.equal("new@example.com");
      expect(client.calls[0].data.externalId).to.equal("user_42");
    });

    it("calls the API when a nested mapped field changed (raw event)", async () => {
      const client = fakeClient();
      await handleSubscriberUpdate(
        rawEvent(userDoc(), userDoc({ profile: { country: "Elsewhere" } })),
        { env: ENV, createClient: client.createClient }
      );
      expect(client.calls).to.have.length(1);
      expect(client.calls[0].data.metadata).to.deep.equal({ country: "Elsewhere" });
    });

    it("calls the API when there is no before state", async () => {
      const client = fakeClient();
      await handleSubscriberUpdate(cloudEvent(undefined, userDoc()), {
        env: ENV,
        createClient: client.createClient,
      });
      expect(client.calls).to.have.length(1);
    });

    it("does nothing when the document was deleted", async () => {
      const client = fakeClient();
      const result = await handleSubscriberUpdate(
        cloudEvent(userDoc(), undefined),
        { env: ENV, createClient: client.createClient }
      );
      expect(client.calls).to.have.length(0);
      expect(result.success).to.equal(true);
    });

    it("stableStringify ignores key order", () => {
      expect(stableStringify({ a: 1, b: { c: 2, d: [1, { e: 3, f: 4 }] } })).to.equal(
        stableStringify({ b: { d: [1, { f: 4, e: 3 }], c: 2 }, a: 1 })
      );
      expect(stableStringify({ a: 1 })).to.not.equal(stableStringify({ a: "1" }));
    });
  });

  describe("logs", () => {
    it("logs document ids and field names, never field values", async () => {
      const client = fakeClient();
      await handleSubscriberUpdate(
        cloudEvent(userDoc(), userDoc({ email: PII.email.replace("jane", "janet") })),
        { env: ENV, createClient: client.createClient }
      );
      await handleSubscriberUpdate(rawEvent(userDoc({ lastSeen: 5 }), userDoc()), {
        env: ENV,
        createClient: client.createClient,
      });
      const text = logs.text();
      expect(text).to.contain("doc-abc");
      expect(text).to.contain("doc-raw");
      expect(text).to.contain("email");
      for (const value of [...Object.values(PII), "janet.pii@example.com", "user_42"]) {
        expect(text).to.not.contain(value);
      }
    });

    it("logs no PII when the PushFire API rejects the request", async () => {
      const realFetch = globalThis.fetch;
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            error: "Validation failed",
            details: `bad email ${PII.email}`,
            errors: [{ path: "email", message: `${PII.email} is invalid` }],
          }),
          { status: 400 }
        )) as typeof fetch;
      try {
        const result = await handleSubscriberUpdate(
          cloudEvent(userDoc({ email: "x" }), userDoc()),
          {
            env: ENV,
            createClient: () =>
              new PushfireClient({
                baseUrl: "https://api.example.test",
                apiKey: "pf_sk_test",
              }),
          }
        );
        expect(result.success).to.equal(false);
      } finally {
        globalThis.fetch = realFetch;
      }
      const text = logs.text();
      expect(text).to.contain("400");
      expect(text).to.contain("email");
      for (const value of Object.values(PII)) {
        expect(text).to.not.contain(value);
      }
    });

    it("logs no response body when the API returns non-JSON", async () => {
      const realFetch = globalThis.fetch;
      globalThis.fetch = (async () =>
        new Response(`upstream echoed ${PII.phoneNumber}`, { status: 502 })) as typeof fetch;
      try {
        await handleSubscriberUpdate(cloudEvent(undefined, userDoc()), {
          env: ENV,
          createClient: () =>
            new PushfireClient({
              baseUrl: "https://api.example.test",
              apiKey: "pf_sk_test",
            }),
        });
      } finally {
        globalThis.fetch = realFetch;
      }
      expect(logs.text()).to.contain("502");
      expect(logs.text()).to.not.contain(PII.phoneNumber);
    });
  });
});
