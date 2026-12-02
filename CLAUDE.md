# CLAUDE.md

Pushfire Subscribers Sync: a Firebase Extension that syncs Firestore subscriber documents to Pushfire. Backend: Firebase (Firestore trigger, Cloud Functions 1st gen as declared in `extension.yaml`).

## Commands

Run these in `functions/` (npm, `package-lock.json`).

| Task | Command |
| --- | --- |
| Install | `npm ci` |
| Build | `npm run build` |
| Typecheck | `npx tsc --noEmit -p .` |
| Unit tests (Mocha) | `npm run test:unit` |
| Integration tests (emulator) | `npm test` |
| Lint | `npm run lint` (the repo has no ESLint config yet) |

Releases: `npm run release` at the repo root (release-it). release-it writes `CHANGELOG.md` and the version in `package.json`, `functions/package.json` and `extension.yaml`. Do not edit them by hand; use Conventional Commits.

## Codebase map

- `extension.yaml`: extension spec. The trigger and params here are what Firebase deploys.
- `functions/src/index.ts`: the `updateSubscriber` function.
- `functions/src/config/`: environment variable resolvers.
- `functions/src/services/`: Firestore parser and mapper, Pushfire API client.
- `functions/test/`: unit tests. `functions/integration-tests/`: emulator setup.

## Environment variables

Firebase Extensions expose each `extension.yaml` param as an environment variable with the same name:
`PUSHFIRE_PROJECT_ID`, `PUSHFIRE_PROJECT_TOKEN` (secret), `PUSHFIRE_MATCHING_COLLECTION`, `PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION`.
Local emulator values live in `functions/integration-tests/extensions/*.env` (git-ignored; never commit).
