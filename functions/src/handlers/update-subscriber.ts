/**
 * Sync trigger body: maps an updated Firestore document and sends it to
 * PushFire `update-subscriber`.
 *
 * Logs carry document ids and field names only, never field values: a
 * subscriber document holds names, emails and phone numbers.
 */

import { FirestoreMapper } from "@/services/firestore/mapping";
import { FirestoreParser } from "@/services/firestore/parser";
import { PushfireError } from "@/services/pushfire/client";
import { FirestoreDocumentData } from "@/types/firestore.types";
import {
  PushfireSuccessResponse,
  SubscriberUpdateRequest,
} from "@/types/pushfire.types";
import { logger } from "@/utils/log/logger";

/**
 * Response structure returned by the Cloud Function.
 */
export interface FunctionResponse {
  /** Indicates whether the operation succeeded */
  success: boolean;
  /** Result data when operation succeeds */
  result?: {
    message?: string;
  };
  /** Error message when operation fails */
  error?: string;
}

/** The PushFire client call the handler needs. */
export interface SubscriberUpdater {
  updateSubscriber(
    payload: SubscriberUpdateRequest
  ): Promise<PushfireSuccessResponse>;
}

/** Injected dependencies, so tests run without Firebase or the network. */
export interface UpdateSubscriberDeps {
  /** Environment (extension params); defaults to `process.env` */
  env?: NodeJS.ProcessEnv;
  /** Creates the PushFire client */
  createClient: () => SubscriberUpdater;
}

/** Message returned when the mapped data did not change. */
export const UNCHANGED_MESSAGE =
  "Mapped subscriber data unchanged, no PushFire call made";

/**
 * Serializes a value with object keys sorted, so two objects with the same
 * content compare equal whatever their key order.
 */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

interface ExtractedDocuments {
  documentId: string | undefined;
  /** `undefined` when the event has no after state (document deleted) */
  after: FirestoreDocumentData | undefined;
  /** `undefined` when the event has no before state */
  before: FirestoreDocumentData | undefined;
}

/**
 * Reads the before and after document data from either event shape:
 * a raw Firestore event (`value` / `oldValue`) or a 2nd-gen CloudEvent
 * (`data.before` / `data.after`).
 */
function extractDocuments(
  event: any,
  parser: FirestoreParser
): ExtractedDocuments {
  if (parser.isRawEvent(event)) {
    const name = event.value?.name;
    return {
      documentId: name ? name.split("/").pop() : undefined,
      after: event.value ? parser.parseDocument(event.value) : undefined,
      before: event.oldValue?.fields
        ? parser.parseDocument(event.oldValue)
        : undefined,
    };
  }

  if (event?.data) {
    const { before, after } = event.data;
    return {
      documentId: event.params?.documentId,
      after: after?.exists ? (after.data() as FirestoreDocumentData) : undefined,
      before: before?.exists
        ? (before.data() as FirestoreDocumentData)
        : undefined,
    };
  }

  throw new Error("Invalid event format: missing data");
}

/**
 * Handles one document update event.
 *
 * @param event - Raw Firestore event or 2nd-gen CloudEvent
 * @param deps - Environment and PushFire client factory
 * @returns Function response with success status
 */
export async function handleSubscriberUpdate(
  event: any,
  deps: UpdateSubscriberDeps
): Promise<FunctionResponse> {
  const env = deps.env ?? process.env;
  const parser = new FirestoreParser();
  const mapper = new FirestoreMapper();
  let documentId: string | undefined;

  try {
    const mappingJson = env.PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION;
    if (!mappingJson) {
      throw new Error(
        "Missing required environment variable: PUSHFIRE_MATCHING_TOKEN_JSON_SCHEMA_CONFIGURATION"
      );
    }

    const documents = extractDocuments(event, parser);
    documentId = documents.documentId;
    logger.info("Processing subscriber update", { documentId });

    if (!documents.after) {
      logger.info("Document was deleted, skipping update", { documentId });
      return {
        success: true,
        result: { message: "Document deleted, no action needed" },
      };
    }

    if (Object.keys(documents.after).length === 0) {
      throw new Error("Failed to parse or extract document data");
    }

    logger.info("Document fields", {
      documentId,
      fields: Object.keys(documents.after).sort(),
    });

    const configuration = mapper.parseConfiguration(mappingJson);
    const mappedData = mapper.mapSubscriberData(documents.after, configuration);

    if (documents.before) {
      const mappedBefore = mapper.mapSubscriberData(
        documents.before,
        configuration
      );
      if (stableStringify(mappedBefore) === stableStringify(mappedData)) {
        logger.info("Mapped data unchanged, skipping PushFire call", {
          documentId,
        });
        return { success: true, result: { message: UNCHANGED_MESSAGE } };
      }
    }

    logger.info("Document data mapped", {
      documentId,
      fields: Object.keys(mappedData).sort(),
    });

    const response = await deps
      .createClient()
      .updateSubscriber({ data: mappedData });

    logger.success("Subscriber updated in PushFire", { documentId });
    return {
      success: true,
      result: { message: response.message },
    };
  } catch (error) {
    if (error instanceof PushfireError) {
      if (error.statusCode === undefined) {
        // No response from the API: a missing secret key or a network error.
        // The message comes from this code or from fetch, not from field values.
        logger.error("PushFire request failed before a response", {
          documentId,
          error: error.message,
        });
        return { success: false, error: error.message };
      }

      logger.error("PushFire API error updating subscriber", {
        documentId,
        statusCode: error.statusCode,
      });

      const errorMessage =
        error.statusCode === 400
          ? `Pushfire API validation error (400): ${error.message}`
          : `Pushfire API error (${error.statusCode}): ${error.message}`;

      return {
        success: false,
        error: errorMessage,
      };
    }

    const errorMessage =
      error instanceof Error ? error.message : "Unknown error occurred";
    logger.error("Error updating subscriber in PushFire", {
      documentId,
      // Messages here come from this code (config, network), not from field values.
      error: errorMessage,
    });

    return {
      success: false,
      error: errorMessage,
    };
  }
}
