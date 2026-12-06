/**
 * Firebase Extension for Pushfire Subscriber Synchronization
 *
 * - `updateSubscriber`: listens to Firestore document updates and syncs the
 *   mapped subscriber data to PushFire.
 * - `getIdentityHash`: callable that returns the PushFire identity hash for the
 *   signed-in Firebase user (identity verification).
 *
 * The handler logic lives in `handlers/`, so tests run without Firebase.
 */

import { getMatchingCollection } from "@/config/env";
import { handleGetIdentityHash } from "@/handlers/get-identity-hash";
import { handleSubscriberUpdate } from "@/handlers/update-subscriber";
import { PushfireClient } from "@/services/pushfire/client";
import { FirestoreDocumentData } from "@/types/firestore.types";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { https } from "firebase-functions/v1";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";

/**
 * Firebase Cloud Function that triggers on Firestore subscriber document updates.
 *
 * Synchronizes subscriber data with Pushfire API using configurable field mapping.
 * It skips the API call when the mapped data did not change.
 *
 * **Required Environment Variables:**
 * - `PUSHFIRE_MATCHING_COLLECTION`: Firestore collection path for subscribers
 *   (the legacy name `MATCHING_COLLECTION_FOR_SUBSCRIBER` still works as a fallback)
 * - `PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION`: JSON field mapping configuration
 */
export const updateSubscriber = onDocumentUpdated(
  {
    document: `${getMatchingCollection()}/{documentId}`,
  },
  async (event: any) =>
    handleSubscriberUpdate(event, {
      createClient: () => new PushfireClient(),
    })
);

/**
 * Reads one Firestore document with the Admin SDK.
 */
async function readDocument(
  collection: string,
  documentId: string
): Promise<FirestoreDocumentData | undefined> {
  if (getApps().length === 0) {
    initializeApp();
  }
  const snapshot = await getFirestore()
    .collection(collection)
    .doc(documentId)
    .get();
  return snapshot.exists
    ? (snapshot.data() as FirestoreDocumentData)
    : undefined;
}

/**
 * Callable function: returns `{ externalId, identityHash }` for the signed-in
 * Firebase user. Refuses unauthenticated callers. The external ID is read from
 * `<PUSHFIRE_MATCHING_COLLECTION>/<auth uid>`; the client cannot choose it.
 *
 * **Environment Variables:**
 * - `PUSHFIRE_IDENTITY_SECRET`: the project's identity secret (`pfid_…`)
 */
export const getIdentityHash = https.onCall(async (data, context) =>
  handleGetIdentityHash(data, context, { readDocument })
);
