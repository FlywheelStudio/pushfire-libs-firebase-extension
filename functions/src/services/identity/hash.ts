/**
 * Identity hash for PushFire identity verification.
 *
 * Contract (PushFire backend decision 047): HMAC-SHA256 with the UTF-8 bytes of
 * the whole identity secret string as the key and the UTF-8 bytes of
 * String(externalId) as the message, encoded as 64 lowercase hex characters.
 * See https://www.pushfire.app/docs/guides/identity-verification
 */

import { createHmac } from "crypto";

/** Docs link for identity verification. */
export const IDENTITY_VERIFICATION_DOCS_URL =
  "https://www.pushfire.app/docs/guides/identity-verification";

/**
 * Computes the identity hash for one external ID.
 *
 * @param identitySecret - The project's identity secret (`pfid_…`), not the `pf_sk_` key
 * @param externalId - The subscriber's external ID; a number hashes as its decimal string
 * @returns 64 lowercase hex characters
 * @throws {Error} If the secret or the external ID is empty
 */
export function identityHash(
  identitySecret: string,
  externalId: string | number
): string {
  if (typeof identitySecret !== "string" || identitySecret.length === 0) {
    throw new Error(
      "identityHash: identitySecret is empty. Set PUSHFIRE_IDENTITY_SECRET to the project's identity secret (pfid_…), not the pf_sk_ API key."
    );
  }
  const message = String(externalId);
  if (externalId === null || externalId === undefined || message.length === 0) {
    throw new Error("identityHash: externalId is empty.");
  }
  return createHmac("sha256", Buffer.from(identitySecret, "utf8"))
    .update(Buffer.from(message, "utf8"))
    .digest("hex");
}
