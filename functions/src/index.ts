/**
 * Firebase Extension for Pushfire Subscriber Synchronization
 *
 * This extension listens to Firestore document updates and synchronizes
 * subscriber data with Pushfire using configurable field mapping.
 *
 * The handler logic lives in `handlers/`, so tests run without Firebase.
 */

import { getMatchingCollection } from "@/config/env";
import { handleSubscriberUpdate } from "@/handlers/update-subscriber";
import { PushfireClient } from "@/services/pushfire/client";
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
