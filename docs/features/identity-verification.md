# Identity verification

Version 0.3.0, released 2026-12-06 as GitHub release `v0.3.0` (PRs #8 and #9). The Firebase
Extensions Hub has only 0.2.1 (publisher `pushfire-subscribers-sync`), which has no
`getIdentityHash`. Install 0.3.0 from the repository; issue #10 tracks the Hub upload. Supports backend decision 047 (backend repo
`docs/decisions/047-identity-verification.md`, live in production since backend v1.32.0 on
2026-12-03, off for every project until the project turns it on). Existing projects keep
unverified access until 2027-12-03.

## What it does

The extension installs a callable function, `getIdentityHash`. After a user signs in with Firebase
Authentication, the app calls it and gets `{ externalId, identityHash }`. The app passes both to
the PushFire SDK login (`login(externalId:identityHash:)` in Swift, `loginSubscriber(identityHash:)`
in Flutter). The identity secret stays in the extension.

The sync trigger (`updateSubscriber`) needs no hash: it calls PushFire with the secret key
(`pf_sk_`), and secret keys never need one.

## How it works

- `extension.yaml`: function `getIdentityHash` (`httpsTrigger`, nodejs22) and the optional secret
  param `PUSHFIRE_IDENTITY_SECRET`. The function name is `ext-<instance-id>-getIdentityHash`, in
  `us-central1`.
- `functions/src/index.ts`: `https.onCall` wrapper.
- `functions/src/handlers/get-identity-hash.ts` (`handleGetIdentityHash`):
  1. No `context.auth`: `unauthenticated`.
  2. No `PUSHFIRE_IDENTITY_SECRET`: `failed-precondition`.
  3. No collection or field mapping configured, or the mapping is not valid: `failed-precondition`.
  4. Reads `<PUSHFIRE_MATCHING_COLLECTION>/<auth uid>`. No document: `not-found`.
  5. Maps the external ID with the same field mapping as the sync trigger. Empty: `failed-precondition`.
  6. Returns `{ externalId, identityHash }`.
  The handler ignores the request data, so a caller cannot choose the external ID.
- `functions/src/services/identity/hash.ts`: HMAC-SHA256 of `String(externalId)` with the whole
  secret as the key, 64 lowercase hex characters.
- Logs carry the uid, the collection and field names only, never the external ID, the hash or
  the secret.

## External services

- PushFire API: the app sends the hash as `X-PushFire-Identity-Hash`. The extension does not call
  the API for this feature.
- Cloud Secret Manager stores `PUSHFIRE_IDENTITY_SECRET` (Blaze plan).

## Testing

`npm run test:unit` in `functions/`:

- `test/identity-hash.spec.ts`: the decision 047 contract vectors, a numeric ID as its decimal
  string, empty secret and empty ID throw.
- `test/get-identity-hash.spec.ts`: refuses a caller without auth; returns the mapped external ID
  and its hash; ignores an external ID from the client; numeric field; no secret
  (`failed-precondition`); no document (`not-found`); no fallback value when the external ID field
  is missing; logs no PII, external ID or secret; missing or invalid mapping
  (`failed-precondition`); the returned external ID equals the one the sync trigger sends.
- `test/extension.spec.ts`: the exported `getIdentityHash` refuses unauthenticated callers.

## Gotchas

- **The document id must be the Firebase Auth uid.** The callable reads only
  `<collection>/<uid>`.
- **Use the returned `externalId`.** A hash of any other value fails.
- **Secret rotation.** The old secret works for 7 days. Call `getIdentityHash` again at the next
  sign-in.

## Decisions

The cross-SDK decisions of 2026-12-06 (secure storage, tag keys, no bulk tag calls in the betas)
do not apply here: the extension stores no hash on a device and sends no tags.
