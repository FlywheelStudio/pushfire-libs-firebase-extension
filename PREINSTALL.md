# Before You Install

## Prerequisites

- **Firebase Project** with Firestore enabled
- **Firebase Blaze plan** (pay-as-you-go billing)
- **PushFire Account** ([Sign up](https://www.pushfire.app/sign-in))
- **PushFire Project** created in your dashboard

## What You'll Need

| Item | Where to Find |
|------|---------------|
| **PushFire Project ID** | PushFire Dashboard → Project Settings |
| **PushFire Secret Key** (starts with `pf_sk_`; a legacy token works until 2027-11-16) | PushFire Dashboard → API Settings |
| **Firestore Collection Name** | Your Firebase Console → Firestore |
| **Field Mapping JSON** | [Schema Builder](https://pushfire.app/extensions/firebase/schema-builder) |
| **PushFire identity secret** (optional, starts with `pfid_`; not the `pf_sk_` key) | PushFire Dashboard → Project Settings → Identity verification |

## Field Mapping Configuration

Use the [Schema Builder](https://pushfire.app/extensions/firebase/schema-builder) to generate your field mapping configuration.

The tool helps you map your Firestore fields to:
- External ID (unique identifier)
- Name
- Email
- Phone
- Custom metadata fields

## Identity verification (optional)

This extension also installs `getIdentityHash`, a callable function. After a user signs in with Firebase Authentication, your app calls it and gets `{ externalId, identityHash }`. The app passes both to the PushFire SDK `login`, so PushFire knows that the login comes from your backend. See the [identity verification guide](https://www.pushfire.app/docs/guides/identity-verification).

- Set the **PushFire identity secret** param to turn it on. Without it, the callable returns `failed-precondition`.
- The callable reads the document `<collection>/<Firebase Auth uid>`. Store each user's document under their uid.
- The extension stores the identity secret, like the secret key, in Cloud Secret Manager, which is a paid service.

## Billing

The extension runs on Cloud Functions (Node.js 22) and uses Cloud Secret Manager for the secret key and the identity secret. Both need the Blaze plan.

## Support

- 📚 [Documentation](https://www.pushfire.app/docs)
- 💬 [Contact Support](mailto:hello@pushfire.app)
