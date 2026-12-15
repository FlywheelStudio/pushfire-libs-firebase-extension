/** Shared fixtures for the unit tests. */

export const MAPPING = JSON.stringify({
  externalId: { sourceName: "uid", targetName: "externalId", type: "text" },
  name: { sourceName: "displayName", targetName: "name", type: "text" },
  email: { sourceName: "email", targetName: "email", type: "text" },
  phone: { sourceName: "phoneNumber", targetName: "phone", type: "text" },
  metadata: {
    targetName: "metadata",
    type: "jsonb",
    fields: [
      { sourceName: "profile.country", targetName: "country", type: "text" },
    ],
  },
});

/** PII values that must never appear in logs. */
export const PII = {
  displayName: "Jane Piiperson",
  email: "jane.pii@example.com",
  phoneNumber: "+15550001111",
  country: "Wakanda-Secret",
};

export function userDoc(overrides: Record<string, unknown> = {}) {
  return {
    uid: "user_42",
    displayName: PII.displayName,
    email: PII.email,
    phoneNumber: PII.phoneNumber,
    profile: { country: PII.country },
    lastSeen: 1,
    ...overrides,
  };
}

/** One request seen by `stubFetch`. */
export interface FetchCall {
  url: string;
  init: RequestInit;
}

/**
 * Replaces `globalThis.fetch` with `respond` and records every call.
 * Call `restore()` in `afterEach`.
 */
export function stubFetch(
  respond: (url: string, init: RequestInit) => Promise<Response> | Response
) {
  const calls: FetchCall[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init: init ?? {} });
    return respond(url, init ?? {});
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = realFetch;
    },
  };
}

/** Captures everything written through console.log / warn / error. */
export function captureConsole() {
  const lines: string[] = [];
  const originals = {
    log: console.log,
    warn: console.warn,
    error: console.error,
    info: console.info,
  };
  const capture = (...args: unknown[]) => {
    lines.push(
      args
        .map((arg) =>
          typeof arg === "string" ? arg : JSON.stringify(arg) ?? String(arg)
        )
        .join(" ")
    );
  };
  console.log = capture;
  console.warn = capture;
  console.error = capture;
  console.info = capture;
  return {
    lines,
    text: () => lines.join("\n"),
    restore: () => {
      console.log = originals.log;
      console.warn = originals.warn;
      console.error = originals.error;
      console.info = originals.info;
    },
  };
}
