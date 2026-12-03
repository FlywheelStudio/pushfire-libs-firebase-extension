import { expect } from "chai";
import { identityHash } from "../src/services/identity/hash";

const SECRET = "pfid_test_secret_0123456789abcdef";

// Test vectors from PushFire backend decision 047 (identity verification).
const VECTORS: Array<[string, string, string]> = [
  [SECRET, "user_42", "5bce94e3b7c422f9ad260cd2abc44b2b2fa73f296683ad1a3b54a437769a45c7"],
  [SECRET, "123", "28a2670e8e93ffde3fa53ea536c2e97b779632a14b8ee0a81f3270b7d4a71580"],
  [SECRET, "alice@example.com", "078615dfb449cf376da967822133763196245f088b73d53ed39cc7ed313314ad"],
  [SECRET, "Zoë-東京", "8a6259549dbd82b43e9aa924e5506c297bc658cf15a46e698d74979413c2a3a0"],
  ["another-secret", "user_42", "5d932a9fc933022922cd5488f445b03cc05d6444a241bf0d8a86b3fac6952dbe"],
];

describe("identityHash", () => {
  for (const [secret, externalId, expected] of VECTORS) {
    it(`matches the contract vector for ${secret} / ${externalId}`, () => {
      expect(identityHash(secret, externalId)).to.equal(expected);
    });
  }

  it("hashes a numeric external ID as its decimal string", () => {
    expect(identityHash(SECRET, 123)).to.equal(VECTORS[1][2]);
  });

  it("throws on an empty secret", () => {
    expect(() => identityHash("", "user_42")).to.throw(/identitySecret is empty/);
  });

  it("throws on an empty external ID", () => {
    expect(() => identityHash(SECRET, "")).to.throw(/externalId is empty/);
  });
});
