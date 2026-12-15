/**
 * Checks that extension.yaml, the exported functions and the docs agree:
 * the params the code reads, the trigger it is deployed with, and the
 * function names and runtime the docs tell users about.
 */
import { expect } from "chai";
import * as fs from "fs";
import * as path from "path";
import { https } from "firebase-functions/v1";
import { captureConsole, MAPPING, stubFetch } from "./helpers";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const yaml = require("js-yaml");

const ROOT = path.join(__dirname, "..", "..");
const SRC = path.join(__dirname, "..", "src");
const spec = yaml.load(fs.readFileSync(path.join(ROOT, "extension.yaml"), "utf8"));

const param = (name: string) =>
  spec.params.find((p: { param: string }) => p.param === name);
const resource = (name: string) =>
  spec.resources.find((r: { name: string }) => r.name === name);

function readSources(dir: string): string {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .map((entry) =>
      entry.isDirectory()
        ? readSources(path.join(dir, entry.name))
        : fs.readFileSync(path.join(dir, entry.name), "utf8")
    )
    .join("\n");
}

describe("extension.yaml", () => {
  it("declares the params with the types the docs describe", () => {
    expect(param("PUSHFIRE_PROJECT_ID")).to.include({ type: "string", required: true });
    expect(param("PUSHFIRE_PROJECT_TOKEN")).to.include({ type: "secret", required: true });
    expect(param("PUSHFIRE_MATCHING_COLLECTION")).to.include({
      type: "string",
      required: true,
    });
    expect(param("PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION")).to.include({
      type: "string",
      required: true,
    });
    expect(param("PUSHFIRE_IDENTITY_SECRET")).to.include({
      type: "secret",
      required: false,
    });
  });

  it("declares every PUSHFIRE_* variable that the code reads", () => {
    const read = new Set(readSources(SRC).match(/PUSHFIRE_[A-Z_]+/g));
    const declared = new Set(spec.params.map((p: { param: string }) => p.param));
    for (const name of read) {
      expect(declared.has(name), `${name} is read by the code`).to.equal(true);
    }
  });

  it("triggers updateSubscriber on document updates only, in the configured collection", () => {
    const trigger = resource("updateSubscriber").properties.eventTrigger;
    expect(trigger.eventType).to.equal(
      "providers/cloud.firestore/eventTypes/document.update"
    );
    expect(trigger.resource).to.equal(
      "projects/${PROJECT_ID}/databases/(default)/documents/${param:PUSHFIRE_MATCHING_COLLECTION}/{documentId}"
    );
  });

  it("declares getIdentityHash as an HTTPS (callable) function", () => {
    expect(resource("getIdentityHash").properties).to.have.property("httpsTrigger");
  });

  it("runs every function on nodejs22, matching functions/package.json engines", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")
    );
    expect(pkg.engines.node).to.equal("22");
    for (const r of spec.resources) {
      expect(r.properties.runtime, r.name).to.equal("nodejs22");
      expect(r.properties.source, r.name).to.equal("functions");
    }
  });

  it("lists the default update-subscriber endpoint as an external service", () => {
    const uris = spec.externalServices.map((s: { pricingUri: string }) => s.pricingUri);
    expect(uris).to.include("https://api.pushfire.app/functions/v1/update-subscriber");
  });

  it("uses the function names that README and POSTINSTALL tell users to call", () => {
    const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
    const postinstall = fs.readFileSync(path.join(ROOT, "POSTINSTALL.md"), "utf8");
    expect(readme).to.contain(`ext-${spec.name}-getIdentityHash`);
    expect(readme).to.contain(`ext-${spec.name}-updateSubscriber`);
    expect(postinstall).to.contain("ext-${param:EXT_INSTANCE_ID}-getIdentityHash");
  });

  it("matches the version in package.json", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    expect(spec.version).to.equal(pkg.version);
  });
});

describe("index.ts exports", () => {
  const ENV_KEYS = [
    "PUSHFIRE_MATCHING_COLLECTION",
    "PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION",
    "PUSHFIRE_PROJECT_TOKEN",
    "PUSHFIRE_IDENTITY_SECRET",
  ];
  const saved: Record<string, string | undefined> = {};
  let logs: ReturnType<typeof captureConsole>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let index: any;

  before(() => {
    for (const key of ENV_KEYS) saved[key] = process.env[key];
    process.env.PUSHFIRE_MATCHING_COLLECTION = "users";
    process.env.PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION = MAPPING;
    process.env.PUSHFIRE_PROJECT_TOKEN = "pf_sk_index_test";
    delete process.env.PUSHFIRE_IDENTITY_SECRET;
    const modulePath = require.resolve("../src/index");
    delete require.cache[modulePath];
    index = require(modulePath);
  });
  after(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });
  beforeEach(() => {
    logs = captureConsole();
  });
  afterEach(() => logs.restore());

  it("exports one function per extension.yaml resource", () => {
    const names = spec.resources.map((r: { name: string }) => r.name).sort();
    expect(Object.keys(index).sort()).to.deep.equal(names);
  });

  it("listens to <PUSHFIRE_MATCHING_COLLECTION>/{documentId} updates", () => {
    const trigger = index.updateSubscriber.__endpoint.eventTrigger;
    expect(trigger.eventType).to.equal("google.cloud.firestore.document.v1.updated");
    expect(trigger.eventFilterPathPatterns.document).to.equal("users/{documentId}");
  });

  it("syncs a raw 1st-gen update event end to end with the secret key from the env", async () => {
    const fetchStub = stubFetch(
      () => new Response(JSON.stringify({ message: "updated" }), { status: 200 })
    );
    const name = "projects/p/databases/(default)/documents/users/doc-1";
    let result: unknown;
    try {
      result = await index.updateSubscriber(
        {
          value: { name, fields: { uid: { stringValue: "user_42" } } },
          oldValue: { name, fields: { uid: { stringValue: "user_41" } } },
          updateMask: { fieldPaths: ["uid"] },
        },
        { eventId: "e1" }
      );
    } finally {
      fetchStub.restore();
    }
    expect(result).to.deep.equal({ success: true, result: { message: "updated" } });
    expect(fetchStub.calls).to.have.length(1);
    const { url, init } = fetchStub.calls[0];
    expect(url).to.equal("https://api.pushfire.app/functions/v1/update-subscriber");
    expect((init.headers as Record<string, string>).Authorization).to.equal(
      "Bearer pf_sk_index_test"
    );
    expect(JSON.parse(String(init.body)).data.externalId).to.equal("user_42");
  });

  it("getIdentityHash refuses an unauthenticated caller", async () => {
    try {
      await index.getIdentityHash.run({}, {});
      expect.fail("expected an error");
    } catch (error) {
      expect(error).to.be.instanceOf(https.HttpsError);
      expect((error as https.HttpsError).code).to.equal("unauthenticated");
    }
  });

  it("getIdentityHash returns failed-precondition without PUSHFIRE_IDENTITY_SECRET", async () => {
    try {
      await index.getIdentityHash.run({}, { auth: { uid: "u" } });
      expect.fail("expected an error");
    } catch (error) {
      expect((error as https.HttpsError).code).to.equal("failed-precondition");
    }
  });
});
