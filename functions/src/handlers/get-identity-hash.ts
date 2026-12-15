/**
 * Callable `getIdentityHash`: returns the PushFire identity hash for the
 * signed-in Firebase user.
 *
 * The external ID comes from the user's own document in the configured
 * collection (`<collection>/<auth uid>`), mapped with the same field mapping the
 * sync trigger uses. The handler never hashes a value that the client sends.
 */

import { getMatchingCollection } from "@/config/env";
import { FirestoreMapper } from "@/services/firestore/mapping";
import {
  IDENTITY_VERIFICATION_DOCS_URL,
  identityHash,
} from "@/services/identity/hash";
import {
  FirestoreDocumentData,
  SubscriberMappingConfiguration,
} from "@/types/firestore.types";
import { logger } from "@/utils/log/logger";
import { https } from "firebase-functions/v1";

/** Name of the extension param that holds the identity secret. */
export const IDENTITY_SECRET_PARAM = "PUSHFIRE_IDENTITY_SECRET";

/** Response of the `getIdentityHash` callable. */
export interface GetIdentityHashResponse {
  /** The external ID the extension sends to PushFire for this user */
  externalId: string;
  /** HMAC-SHA256 of `externalId`, 64 lowercase hex characters */
  identityHash: string;
}

/** The parts of the callable context the handler reads. */
export interface CallableContextLike {
  auth?: { uid: string } | null;
}

/** Injected dependencies, so tests run without Firebase. */
export interface GetIdentityHashDeps {
  /** Environment (extension params); defaults to `process.env` */
  env?: NodeJS.ProcessEnv;
  /** Reads `<collection>/<documentId>`; returns `undefined` when it does not exist */
  readDocument: (
    collection: string,
    documentId: string
  ) => Promise<FirestoreDocumentData | undefined>;
}

/**
 * Handles one `getIdentityHash` call.
 *
 * @param _data - Client payload. Ignored on purpose: the client cannot choose the external ID.
 * @param context - Callable context; `context.auth` is required
 * @param deps - Environment and Firestore reader
 * @returns `{ externalId, identityHash }`
 * @throws {https.HttpsError} `unauthenticated`, `failed-precondition` or `not-found`
 */
export async function handleGetIdentityHash(
  _data: unknown,
  context: CallableContextLike,
  deps: GetIdentityHashDeps
): Promise<GetIdentityHashResponse> {
  const env = deps.env ?? process.env;
  const uid = context.auth?.uid;

  if (!uid) {
    throw new https.HttpsError(
      "unauthenticated",
      "Sign in with Firebase Authentication before you call getIdentityHash."
    );
  }

  const secret = env[IDENTITY_SECRET_PARAM];
  if (!secret) {
    logger.warning("getIdentityHash: PUSHFIRE_IDENTITY_SECRET is not set");
    throw new https.HttpsError(
      "failed-precondition",
      `Identity verification is not configured: set the extension param ${IDENTITY_SECRET_PARAM}. See ${IDENTITY_VERIFICATION_DOCS_URL}`
    );
  }

  const collection = getMatchingCollection(env);
  const mappingJson = env.PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION;
  if (!collection || !mappingJson) {
    logger.error("getIdentityHash: collection or field mapping is not set");
    throw new https.HttpsError(
      "failed-precondition",
      "The extension's collection or field mapping is not configured."
    );
  }

  const mapper = new FirestoreMapper();
  let configuration: SubscriberMappingConfiguration;
  try {
    configuration = mapper.parseConfiguration(mappingJson);
  } catch (error) {
    logger.error("getIdentityHash: field mapping is invalid", {
      error: error instanceof Error ? error.message : String(error),
    });
    throw new https.HttpsError(
      "failed-precondition",
      "The extension's field mapping is not valid."
    );
  }

  const documentData = await deps.readDocument(collection, uid);
  if (!documentData) {
    logger.warning("getIdentityHash: no subscriber document for user", {
      uid,
      collection,
    });
    throw new https.HttpsError(
      "not-found",
      `No document ${collection}/<your uid> exists for the signed-in user.`
    );
  }

  const externalId = mapper.mapExternalId(documentData, configuration);
  if (externalId === null) {
    logger.warning("getIdentityHash: external ID field is empty", {
      uid,
      field: configuration.externalId.sourceName,
    });
    throw new https.HttpsError(
      "failed-precondition",
      `The signed-in user's document has no value in the external ID field "${configuration.externalId.sourceName}".`
    );
  }

  logger.info("getIdentityHash: issued identity hash", { uid });
  return { externalId, identityHash: identityHash(secret, externalId) };
}
