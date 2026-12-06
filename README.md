# PushFire Subscribers Sync - Firebase Extension

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Version](https://img.shields.io/badge/version-0.3.0-green.svg)](https://github.com/FlywheelStudio/pushfire-libs-firebase-extension)

Automatically synchronize your Firebase users with PushFire to enable powerful push notification workflows, audience segmentation, and personalized messaging.

## Overview

The **PushFire Subscribers Sync** extension monitors your Firestore collection for document updates and automatically synchronizes subscriber data with [PushFire](https://pushfire.app).

### Features

- 🔄 **Real-time synchronization**: Automatically sync user data when Firestore documents are updated
- 🎯 **Flexible field mapping**: Map any Firestore field structure to PushFire's subscriber format
- 🔧 **Easy configuration**: Use the visual Schema Builder to generate field mapping configurations
- 📊 **Support for complex data**: Handle nested objects, arrays, and custom metadata
- 🚀 **Zero maintenance**: Runs automatically in the background

## Prerequisites

- **Firebase Project** with Firestore enabled
- **Firebase Blaze plan** (pay-as-you-go billing)
- **PushFire Account** ([Sign up here](https://www.pushfire.app/sign-in))
- **PushFire Project** created in your dashboard

## Installation

The Firebase Extensions Hub has this extension only at version 0.2.1
(`firebase ext:install pushfire-subscribers-sync/pushfire-subscribers-sync`). Version 0.2.1 has no
`getIdentityHash` callable. To get 0.3.0, install it from this repository with the Firebase CLI.

1. Clone the repository and build the functions:

   ```bash
   git clone https://github.com/FlywheelStudio/pushfire-libs-firebase-extension
   cd pushfire-libs-firebase-extension/functions
   npm install
   npm run build
   cd ../..
   ```

2. From your Firebase project directory (the one with `firebase.json`), add the extension and
   deploy it. Adjust the path to where you cloned the repository.

   ```bash
   firebase ext:install ./pushfire-libs-firebase-extension --project=YOUR_FIREBASE_PROJECT_ID
   firebase deploy --only extensions --project=YOUR_FIREBASE_PROJECT_ID
   ```

To install a specific release, run `git checkout v0.3.0` in the clone before you build.

## Configuration

During installation, you'll need to provide:

1. **PushFire Project ID**: Available in your [PushFire Dashboard](https://pushfire.app/dashboard) under Project Overview
2. **PushFire Secret Key**: The project's secret API key, which starts with `pf_sk_`. Copy it in your [PushFire Dashboard](https://pushfire.app/dashboard) under API Settings. The function runs on the server, so use the secret key, not the public `pf_pk_` key. A legacy project token (no `pf_` prefix) works until 2027-11-16
3. **Firestore Collection Name**: The name of your Firestore collection (e.g., `users`, `subscribers`)
4. **Field Mapping Configuration**: JSON configuration mapping Firestore fields to PushFire format
5. **PushFire identity secret** (optional): Starts with `pfid_`. Set it to enable the `getIdentityHash` callable for [identity verification](#identity-verification). It is not the `pf_sk_` secret key

## Field Mapping

Use the [Schema Builder](https://pushfire.app/extensions/firebase/schema-builder) to generate your field mapping configuration.

The Schema Builder helps you map:

- **External ID**: Unique identifier field
- **Name**: Display name field
- **Email**: Email address field
- **Phone**: Phone number field
- **Metadata**: Custom fields using nested paths with dot notation (e.g., `profile.country`)

### Example

For a Firestore document:

```json
{
  "uid": "user123",
  "displayName": "John Doe",
  "email": "john@example.com",
  "phoneNumber": "+1234567890",
  "profile": {
    "country": "USA"
  }
}
```

Use the Schema Builder to generate the mapping configuration automatically.

## Usage

Once installed, the extension works automatically:

1. Update a document in your configured Firestore collection
2. The extension automatically syncs the data to PushFire

**Important**: The extension only triggers on document **updates**, not creates. It also calls PushFire only when the **mapped** data changes: an update that touches only unmapped fields (for example `lastSeen`) makes no API call. For a new user, create the document, then make an update that changes at least one mapped field (external ID, name, email, phone or a metadata field). If a sync fails, the next update that changes a mapped field sends it again.

## Identity verification

Identity verification stops someone who extracts your public key (`pf_pk_`) from your app from logging in as one of your users. PushFire then accepts a login only with an **identity hash** that your backend computed. Guide: https://www.pushfire.app/docs/guides/identity-verification

This extension computes the hash for you with the `getIdentityHash` callable function.

### Set it up

1. In the PushFire dashboard, generate the project's **identity secret** (starts with `pfid_`). It is not the `pf_sk_` secret key.
2. Set the extension param **PushFire identity secret** (`PUSHFIRE_IDENTITY_SECRET`): Firebase Console → Extensions → PushFire Subscribers Sync → Reconfigure.
3. Store each user's document at `<collection>/<Firebase Auth uid>`. The callable reads the document whose id is the signed-in user's uid, and takes the external ID from the field that your mapping configuration maps to **External ID**.

### Call it from your app after Firebase sign-in

The callable is named `ext-<instance-id>-getIdentityHash`. With the default instance id, that is `ext-pushfire-subscribers-sync-getIdentityHash`. It runs in `us-central1`.

```javascript
import { getFunctions, httpsCallable } from "firebase/functions";

// After the user signs in with Firebase Authentication:
const getIdentityHash = httpsCallable(
  getFunctions(app, "us-central1"),
  "ext-pushfire-subscribers-sync-getIdentityHash"
);
const { data } = await getIdentityHash();
// data = { externalId: "user_42", identityHash: "5bce94e3…" }

// Log in to PushFire with exactly this externalId and its hash.
// Pass the hash as the PushFire SDK's identityHash login option.
```

Flutter (`cloud_functions`):

```dart
final result = await FirebaseFunctions.instanceFor(region: 'us-central1')
    .httpsCallable('ext-pushfire-subscribers-sync-getIdentityHash')
    .call();
final externalId = result.data['externalId'] as String;
final identityHash = result.data['identityHash'] as String;
// Log in to PushFire with externalId and identityHash.
```

- Use the `externalId` the callable returns. It is the same value the extension syncs to PushFire. A hash of any other value fails.
- The callable ignores anything the app sends. It hashes only the signed-in user's own external ID.
- Errors: `unauthenticated` (the caller is not signed in), `failed-precondition` (no identity secret set, or the user's document has no external ID value), `not-found` (no document for the user's uid).
- The hash stays the same until you rotate the identity secret. After a rotation, the old secret works for 7 days, so call `getIdentityHash` again at the next sign-in.

### Viewing Logs

The logs show document ids and field names only, never field values.

```bash
firebase functions:log --only ext-pushfire-subscribers-sync-updateSubscriber
```

Or view logs in the [Firebase Console](https://console.firebase.google.com/) under **Functions** > **Logs**.

## Troubleshooting

### Extension Not Triggering

- Verify the collection name matches exactly
- Ensure you're updating documents (not just creating)
- Check Firebase Functions logs for errors

### Authentication Errors

- Verify your secret key (`pf_sk_`) is correct
- Ensure the Project ID matches your PushFire project
- Regenerate the token if needed

### Field Mapping Errors

- Validate your JSON configuration syntax
- Check field names match your Firestore structure
- Use the [Schema Builder](https://pushfire.app/extensions/firebase/schema-builder) to regenerate configuration

## Support

- 📚 [Documentation](https://www.pushfire.app/docs)
- 🛠️ [Schema Builder](https://pushfire.app/extensions/firebase/schema-builder)
- 💬 [Contact Support](mailto:hello@pushfire.app)
- 🐛 [GitHub Issues](https://github.com/FlywheelStudio/pushfire-libs-firebase-extension/issues)

## License

Apache License 2.0 - See [LICENSE](LICENSE) file for details.

## Author

**PushFire** - A product of Flywheel Studio

- Website: [pushfire.app](https://pushfire.app)
- GitHub: [@FlywheelStudio](https://github.com/FlywheelStudio)

**Maintainer**: Ender Puentes ([@enderpuentes](https://github.com/enderpuentes))

---

**Ready to get started?** Install the extension and visit the [Schema Builder](https://pushfire.app/extensions/firebase/schema-builder) to configure your field mappings! 🚀
