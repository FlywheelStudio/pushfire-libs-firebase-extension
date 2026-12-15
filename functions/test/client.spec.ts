import { expect } from "chai";
import { PushfireClient, PushfireError } from "../src/services/pushfire/client";
import { SubscriberUpdateRequest } from "../src/types/pushfire.types";
import { captureConsole, PII, stubFetch } from "./helpers";

const PAYLOAD: SubscriberUpdateRequest = {
  data: {
    id: null,
    externalId: "user_42",
    name: PII.displayName,
    email: PII.email,
    phone: PII.phoneNumber,
    metadata: { country: PII.country },
  },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

async function expectPushfireError(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    expect(error).to.be.instanceOf(PushfireError);
    return error as PushfireError;
  }
  throw new Error("expected PushfireError");
}

describe("PushfireClient", () => {
  let logs: ReturnType<typeof captureConsole>;
  let fetchStub: ReturnType<typeof stubFetch> | undefined;
  const realToken = process.env.PUSHFIRE_PROJECT_TOKEN;

  beforeEach(() => {
    logs = captureConsole();
  });
  afterEach(() => {
    logs.restore();
    fetchStub?.restore();
    fetchStub = undefined;
    if (realToken === undefined) delete process.env.PUSHFIRE_PROJECT_TOKEN;
    else process.env.PUSHFIRE_PROJECT_TOKEN = realToken;
  });

  describe("configuration", () => {
    it("reads the secret key from PUSHFIRE_PROJECT_TOKEN", async () => {
      process.env.PUSHFIRE_PROJECT_TOKEN = "pf_sk_from_env";
      fetchStub = stubFetch(() => json({ message: "ok" }));
      await new PushfireClient().updateSubscriber(PAYLOAD);
      const headers = fetchStub.calls[0].init.headers as Record<string, string>;
      expect(headers.Authorization).to.equal("Bearer pf_sk_from_env");
    });

    it("throws when no secret key is set", () => {
      delete process.env.PUSHFIRE_PROJECT_TOKEN;
      expect(() => new PushfireClient()).to.throw(
        PushfireError,
        "Missing required environment variable: PUSHFIRE_PROJECT_TOKEN"
      );
    });

    it("treats an empty PUSHFIRE_PROJECT_TOKEN as not set", () => {
      process.env.PUSHFIRE_PROJECT_TOKEN = "";
      expect(() => new PushfireClient()).to.throw(PushfireError);
    });

    it("calls the production update-subscriber endpoint by default", async () => {
      fetchStub = stubFetch(() => json({ message: "ok" }));
      await new PushfireClient({ apiKey: "k" } as never).updateSubscriber(PAYLOAD);
      expect(fetchStub.calls[0].url).to.equal(
        "https://api.pushfire.app/functions/v1/update-subscriber"
      );
    });

    it("drops a trailing slash from a custom base URL", async () => {
      fetchStub = stubFetch(() => json({ message: "ok" }));
      await new PushfireClient({
        baseUrl: "https://api.example.test/v1/",
        apiKey: "k",
      }).updateSubscriber(PAYLOAD);
      expect(fetchStub.calls[0].url).to.equal(
        "https://api.example.test/v1/update-subscriber"
      );
    });
  });

  describe("request", () => {
    it("sends PATCH with JSON content type, bearer token and the payload as body", async () => {
      fetchStub = stubFetch(() => json({ message: "Subscriber updated" }));
      const result = await new PushfireClient({
        baseUrl: "https://api.example.test",
        apiKey: "pf_sk_test",
      }).updateSubscriber(PAYLOAD);

      expect(fetchStub.calls).to.have.length(1);
      const { init } = fetchStub.calls[0];
      expect(init.method).to.equal("PATCH");
      expect(init.headers).to.deep.equal({
        "Content-Type": "application/json",
        Authorization: "Bearer pf_sk_test",
      });
      expect(JSON.parse(String(init.body))).to.deep.equal(PAYLOAD);
      expect(init.signal).to.be.instanceOf(AbortSignal);
      expect(result).to.deep.equal({ message: "Subscriber updated" });
    });

    it("makes one request and does not retry on failure", async () => {
      fetchStub = stubFetch(() => json({ error: "boom" }, 500));
      await expectPushfireError(
        new PushfireClient({ baseUrl: "https://x.test", apiKey: "k" }).updateSubscriber(
          PAYLOAD
        )
      );
      expect(fetchStub.calls).to.have.length(1);
    });
  });

  describe("errors", () => {
    const client = () =>
      new PushfireClient({ baseUrl: "https://x.test", apiKey: "pf_sk_secret_value" });

    it("joins validation errors (path: message) and keeps the status", async () => {
      fetchStub = stubFetch(() =>
        json(
          {
            error: "Validation failed",
            errors: [
              { path: "email", message: "invalid" },
              { path: "phone", message: "too short" },
            ],
          },
          400
        )
      );
      const error = await expectPushfireError(client().updateSubscriber(PAYLOAD));
      expect(error.statusCode).to.equal(400);
      expect(error.message).to.equal(
        "Validation errors: email: invalid; phone: too short"
      );
    });

    it("uses error and details when there are no validation errors", async () => {
      fetchStub = stubFetch(() => json({ error: "Unauthorized", details: "bad key" }, 401));
      const error = await expectPushfireError(client().updateSubscriber(PAYLOAD));
      expect(error.statusCode).to.equal(401);
      expect(error.message).to.equal("Unauthorized: bad key");
    });

    it("uses the error label alone", async () => {
      fetchStub = stubFetch(() => json({ error: "Not found" }, 404));
      const error = await expectPushfireError(client().updateSubscriber(PAYLOAD));
      expect(error.statusCode).to.equal(404);
      expect(error.message).to.equal("Not found");
    });

    it("uses a default message for an empty JSON error body", async () => {
      fetchStub = stubFetch(() => json({}, 500));
      const error = await expectPushfireError(client().updateSubscriber(PAYLOAD));
      expect(error.statusCode).to.equal(500);
      expect(error.message).to.equal("Failed to update subscriber");
    });

    it("handles a JSON error body that is not an object", async () => {
      fetchStub = stubFetch(() => json(null, 503));
      const error = await expectPushfireError(client().updateSubscriber(PAYLOAD));
      expect(error.statusCode).to.equal(503);
      expect(error.message).to.equal("Failed to update subscriber");
    });

    it("reports a non-JSON error body with its status", async () => {
      fetchStub = stubFetch(() => new Response("Bad Gateway", { status: 502 }));
      const error = await expectPushfireError(client().updateSubscriber(PAYLOAD));
      expect(error.statusCode).to.equal(502);
      expect(error.message).to.equal("API returned 502: Bad Gateway");
    });

    it("reports an empty non-JSON error body", async () => {
      fetchStub = stubFetch(() => new Response("", { status: 500 }));
      const error = await expectPushfireError(client().updateSubscriber(PAYLOAD));
      expect(error.message).to.equal("API returned 500: Unknown error");
    });

    it("reports a 2xx body that is not JSON with its status and without the body", async () => {
      fetchStub = stubFetch(
        () => new Response(`<html>${PII.email}</html>`, { status: 200 })
      );
      const error = await expectPushfireError(client().updateSubscriber(PAYLOAD));
      expect(error.statusCode).to.equal(200);
      expect(error.message).to.not.contain(PII.email);
    });

    it("wraps a network failure without a status code", async () => {
      fetchStub = stubFetch(() => {
        throw new TypeError("fetch failed");
      });
      const error = await expectPushfireError(client().updateSubscriber(PAYLOAD));
      expect(error.statusCode).to.equal(undefined);
      expect(error.message).to.equal("Network error: fetch failed");
    });

    it("aborts after the timeout and reports 408", async () => {
      fetchStub = stubFetch(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => {
              const abort = new Error("aborted");
              abort.name = "AbortError";
              reject(abort);
            });
          })
      );
      const error = await expectPushfireError(
        new PushfireClient({
          baseUrl: "https://x.test",
          apiKey: "k",
          timeout: 20,
        }).updateSubscriber(PAYLOAD)
      );
      expect(error.statusCode).to.equal(408);
      expect(error.message).to.equal("Request timeout after 20ms");
    });

    it("reports 408 when the timeout fires while a 2xx body is read", async () => {
      fetchStub = stubFetch((_url, init) => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"message":'));
            init.signal?.addEventListener("abort", () => {
              const abort = new Error("aborted");
              abort.name = "AbortError";
              controller.error(abort);
            });
          },
        });
        return new Response(body, { status: 200 });
      });
      const error = await expectPushfireError(
        new PushfireClient({
          baseUrl: "https://x.test",
          apiKey: "k",
          timeout: 20,
        }).updateSubscriber(PAYLOAD)
      );
      expect(error.statusCode).to.equal(408);
      expect(error.message).to.equal("Request timeout after 20ms");
    });

    it("defaults the timeout to 10 seconds", async () => {
      const realSetTimeout = globalThis.setTimeout;
      const delays: number[] = [];
      globalThis.setTimeout = ((fn: () => void, ms?: number) => {
        delays.push(ms ?? 0);
        return realSetTimeout(fn, 0);
      }) as typeof setTimeout;
      fetchStub = stubFetch(() => json({ message: "ok" }));
      try {
        await new PushfireClient({ baseUrl: "https://x.test", apiKey: "k" }).updateSubscriber(
          PAYLOAD
        );
      } finally {
        globalThis.setTimeout = realSetTimeout;
      }
      expect(delays).to.include(10000);
    });

    it("clears the timeout when the request fails", async () => {
      const realClear = globalThis.clearTimeout;
      let cleared = 0;
      globalThis.clearTimeout = ((id: unknown) => {
        cleared++;
        return realClear(id as NodeJS.Timeout);
      }) as typeof clearTimeout;
      fetchStub = stubFetch(() => {
        throw new TypeError("fetch failed");
      });
      try {
        await expectPushfireError(client().updateSubscriber(PAYLOAD));
      } finally {
        globalThis.clearTimeout = realClear;
      }
      expect(cleared).to.be.greaterThan(0);
    });

    it("logs the status, error label and field names only", async () => {
      fetchStub = stubFetch(() =>
        json(
          {
            error: "Validation failed",
            details: `bad ${PII.email}`,
            errors: [{ path: "email", message: `${PII.email} is invalid` }],
          },
          400
        )
      );
      await expectPushfireError(client().updateSubscriber(PAYLOAD));
      const text = logs.text();
      expect(text).to.contain("400");
      expect(text).to.contain("Validation failed");
      expect(text).to.contain("email");
      for (const value of Object.values(PII)) {
        expect(text).to.not.contain(value);
      }
      expect(text).to.not.contain("pf_sk_secret_value");
    });
  });
});
