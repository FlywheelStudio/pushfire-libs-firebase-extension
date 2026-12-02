/**
 * Name of the extension parameter that holds the subscriber collection.
 * Firebase Extensions expose each param as an environment variable with the same name.
 */
export const MATCHING_COLLECTION_PARAM = "PUSHFIRE_MATCHING_COLLECTION";

/**
 * Old environment variable name. The code read this name before issue #1.
 * It stays as a fallback for local or emulator setups that still set it.
 */
export const LEGACY_MATCHING_COLLECTION_ENV =
  "MATCHING_COLLECTION_FOR_SUBSCRIBER";

/**
 * Returns the Firestore collection path that holds subscriber documents.
 *
 * Reads `PUSHFIRE_MATCHING_COLLECTION` first, then the legacy
 * `MATCHING_COLLECTION_FOR_SUBSCRIBER`. Empty values count as not set.
 *
 * @param env - Environment to read; defaults to `process.env`
 * @returns The collection path, or `undefined` when neither name is set
 */
export function getMatchingCollection(
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  const value =
    env[MATCHING_COLLECTION_PARAM]?.trim() ||
    env[LEGACY_MATCHING_COLLECTION_ENV]?.trim();
  return value || undefined;
}
