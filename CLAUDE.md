# CLAUDE.md

Pushfire Subscribers Sync: a Firebase Extension that syncs Firestore subscriber documents to Pushfire. Backend: Firebase (Firestore trigger and the `getIdentityHash` callable, Cloud Functions 1st gen on nodejs22 as declared in `extension.yaml`).

## Commands

Run these in `functions/` (npm, `package-lock.json`).

| Task | Command |
| --- | --- |
| Install | `npm ci` |
| Build | `npm run build` |
| Typecheck | `npx tsc --noEmit -p .` |
| Unit tests (Mocha) | `npm run test:unit` (or `npm test` at the repo root) |
| Integration tests (emulator, needs Java) | `npm test` |
| Lint | `npm run lint` (the repo has no ESLint config yet) |

Releases: `npm run release` at the repo root (release-it). release-it writes `CHANGELOG.md` and the version in `package.json`, `functions/package.json` and `extension.yaml`. Do not edit them by hand; use Conventional Commits.

## Codebase map

- `extension.yaml`: extension spec. The trigger and params here are what Firebase deploys.
- `functions/src/index.ts`: thin wrappers that export `updateSubscriber` (trigger) and `getIdentityHash` (callable).
- `functions/src/handlers/`: the testable bodies of both functions.
- `functions/src/config/`: environment variable resolvers.
- `functions/src/services/`: Firestore parser and mapper, Pushfire API client.
- `functions/test/`: unit tests. CI (`.github/workflows/ci.yml`) runs `npm ci`, the typecheck and the unit tests on every PR and push to `main`. `functions/integration-tests/`: emulator setup.
- `docs/`: docs index, state and feature docs. Start at `docs/INDEX.md`.

## Environment variables

Firebase Extensions expose each `extension.yaml` param as an environment variable with the same name:
`PUSHFIRE_PROJECT_ID`, `PUSHFIRE_PROJECT_TOKEN` (secret), `PUSHFIRE_MATCHING_COLLECTION`, `PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION`, `PUSHFIRE_IDENTITY_SECRET` (secret, optional).
Local emulator values live in `functions/integration-tests/extensions/*.env` (git-ignored; never commit).

## Changelog (every production release)

Every production release gets a public changelog entry at https://www.pushfire.app/changelog, in
the same session. A production release is a new version published to the Firebase Extensions Hub.

1. Verify the change is live for users: deployed, and its feature flag (if any) on in production.
   Flagged-off work gets no entry until the flag is on.
2. Write the entry as a Sanity draft. Follow `pushfire-cms` `content/changelog/README.md`
   ([GitHub](https://github.com/FlywheelStudio/pushfire-cms/blob/main/content/changelog/README.md)).
   Write in human terms: what changed, who it helps, how to use it. No commit hashes or internal
   names. Only SDK entries show a version number.
3. Update every public docs guide the change affects (Sanity drafts). When the API changes, also
   update `pushfire-website` `src/app/openapi.json` and `src/lib/llms-txt.ts`.
4. Major release (new surface or integration, breaking change, pricing change): draft a launch blog
   post with setup steps, examples and an FAQ. Link the post and the entry both ways.
5. Tell Erik which drafts are ready. Erik publishes; Claude never publishes.

Release-please PRs keep their generated text. Do not put this checklist in the release PR.
