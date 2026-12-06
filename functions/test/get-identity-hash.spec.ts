import { expect } from "chai";
import { https } from "firebase-functions/v1";
import { handleGetIdentityHash } from "../src/handlers/get-identity-hash";
import { identityHash } from "../src/services/identity/hash";
import { captureConsole, MAPPING, PII, userDoc } from "./helpers";

const SECRET = "pfid_test_secret_0123456789abcdef";
const ENV = {
  PUSHFIRE_IDENTITY_SECRET: SECRET,
  PUSHFIRE_MATCHING_COLLECTION: "users",
  PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION: MAPPING,
};

function reader(docs: Record<string, Record<string, unknown>>) {
  const reads: string[] = [];
  return {
    reads,
    readDocument: async (collection: string, id: string) => {
      reads.push(`${collection}/${id}`);
      return docs[`${collection}/${id}`];
    },
  };
}

async function expectHttpsError(promise: Promise<unknown>, code: string) {
  try {
    await promise;
  } catch (error) {
    expect(error).to.be.instanceOf(https.HttpsError);
    expect((error as https.HttpsError).code).to.equal(code);
    return error as https.HttpsError;
  }
  throw new Error(`expected HttpsError ${code}`);
}

describe("getIdentityHash callable", () => {
  let logs: ReturnType<typeof captureConsole>;
  beforeEach(() => {
    logs = captureConsole();
  });
  afterEach(() => logs.restore());

  it("refuses a caller without context.auth", async () => {
    const deps = reader({ "users/firebase-uid-1": userDoc() });
    await expectHttpsError(
      handleGetIdentityHash({}, {}, { env: ENV, ...deps }),
      "unauthenticated"
    );
    await expectHttpsError(
      handleGetIdentityHash({}, { auth: null }, { env: ENV, ...deps }),
      "unauthenticated"
    );
    expect(deps.reads).to.deep.equal([]);
  });

  it("returns the externalId mapped from the caller's own document and its hash", async () => {
    const deps = reader({ "users/firebase-uid-1": userDoc() });
    const result = await handleGetIdentityHash(
      {},
      { auth: { uid: "firebase-uid-1" } },
      { env: ENV, ...deps }
    );
    expect(result).to.deep.equal({
      externalId: "user_42",
      identityHash:
        "5bce94e3b7c422f9ad260cd2abc44b2b2fa73f296683ad1a3b54a437769a45c7",
    });
    expect(deps.reads).to.deep.equal(["users/firebase-uid-1"]);
  });

  it("ignores an externalId that the client sends", async () => {
    const deps = reader({
      "users/attacker": userDoc({ uid: "attacker_ext" }),
      "users/victim": userDoc({ uid: "victim_ext" }),
    });
    const result = await handleGetIdentityHash(
      { externalId: "victim_ext", uid: "victim" },
      { auth: { uid: "attacker" } },
      { env: ENV, ...deps }
    );
    expect(result.externalId).to.equal("attacker_ext");
    expect(result.identityHash).to.equal(identityHash(SECRET, "attacker_ext"));
    expect(deps.reads).to.deep.equal(["users/attacker"]);
  });

  it("hashes a numeric external ID field as its decimal string", async () => {
    const deps = reader({ "users/u": userDoc({ uid: 123 }) });
    const result = await handleGetIdentityHash(
      {},
      { auth: { uid: "u" } },
      { env: ENV, ...deps }
    );
    expect(result).to.deep.equal({
      externalId: "123",
      identityHash:
        "28a2670e8e93ffde3fa53ea536c2e97b779632a14b8ee0a81f3270b7d4a71580",
    });
  });

  it("fails with failed-precondition when the identity secret is not set", async () => {
    const deps = reader({ "users/u": userDoc() });
    const error = await expectHttpsError(
      handleGetIdentityHash(
        {},
        { auth: { uid: "u" } },
        { env: { ...ENV, PUSHFIRE_IDENTITY_SECRET: "" }, ...deps }
      ),
      "failed-precondition"
    );
    expect(error.message).to.contain("PUSHFIRE_IDENTITY_SECRET");
    expect(error.message).to.contain(
      "https://www.pushfire.app/docs/guides/identity-verification"
    );
  });

  it("fails with not-found when the caller has no document", async () => {
    await expectHttpsError(
      handleGetIdentityHash(
        {},
        { auth: { uid: "nobody" } },
        { env: ENV, ...reader({}) }
      ),
      "not-found"
    );
  });

  it("refuses to hash a fallback value when the external ID field is missing", async () => {
    const mapping = JSON.parse(MAPPING);
    mapping.externalId.fallbackValue = "shared-fallback";
    const doc = userDoc();
    delete (doc as Record<string, unknown>).uid;
    await expectHttpsError(
      handleGetIdentityHash(
        {},
        { auth: { uid: "u" } },
        {
          env: {
            ...ENV,
            PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION:
              JSON.stringify(mapping),
          },
          ...reader({ "users/u": doc }),
        }
      ),
      "failed-precondition"
    );
  });

  it("logs no PII, no external ID and no secret", async () => {
    const deps = reader({ "users/u": userDoc({ uid: PII.email }) });
    await handleGetIdentityHash({}, { auth: { uid: "u" } }, { env: ENV, ...deps });
    const text = logs.text();
    expect(text).to.contain("u");
    for (const value of Object.values(PII)) {
      expect(text).to.not.contain(value);
    }
    expect(text).to.not.contain(SECRET);
    expect(text).to.not.contain(identityHash(SECRET, PII.email));
  });
});
