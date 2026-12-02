import { expect } from "chai";
import {
  getMatchingCollection,
  LEGACY_MATCHING_COLLECTION_ENV,
  MATCHING_COLLECTION_PARAM,
} from "../src/config/env";

describe("getMatchingCollection", () => {
  it("reads PUSHFIRE_MATCHING_COLLECTION, the extension.yaml param", () => {
    expect(
      getMatchingCollection({ PUSHFIRE_MATCHING_COLLECTION: "users" })
    ).to.equal("users");
  });

  it("falls back to the legacy MATCHING_COLLECTION_FOR_SUBSCRIBER", () => {
    expect(
      getMatchingCollection({ MATCHING_COLLECTION_FOR_SUBSCRIBER: "legacy" })
    ).to.equal("legacy");
  });

  it("prefers the param name when both names are set", () => {
    expect(
      getMatchingCollection({
        PUSHFIRE_MATCHING_COLLECTION: "users",
        MATCHING_COLLECTION_FOR_SUBSCRIBER: "legacy",
      })
    ).to.equal("users");
  });

  it("treats an empty param as not set", () => {
    expect(
      getMatchingCollection({
        PUSHFIRE_MATCHING_COLLECTION: "  ",
        MATCHING_COLLECTION_FOR_SUBSCRIBER: "legacy",
      })
    ).to.equal("legacy");
  });

  it("returns undefined when neither name is set", () => {
    expect(getMatchingCollection({})).to.equal(undefined);
  });

  it("uses the param name declared in extension.yaml", () => {
    const fs = require("fs");
    const path = require("path");
    const yaml = fs.readFileSync(
      path.join(__dirname, "..", "..", "extension.yaml"),
      "utf8"
    );
    expect(yaml).to.contain(`- param: ${MATCHING_COLLECTION_PARAM}`);
    expect(yaml).to.contain(`\${param:${MATCHING_COLLECTION_PARAM}}`);
    expect(yaml).not.to.contain(LEGACY_MATCHING_COLLECTION_ENV);
  });

  it("is what index.ts uses for the trigger document path", () => {
    const fs = require("fs");
    const path = require("path");
    const index = fs.readFileSync(
      path.join(__dirname, "..", "src", "index.ts"),
      "utf8"
    );
    expect(index).to.contain("getMatchingCollection()");
    expect(index).not.to.match(/process\.env\.MATCHING_COLLECTION_FOR_SUBSCRIBER/);
  });
});
