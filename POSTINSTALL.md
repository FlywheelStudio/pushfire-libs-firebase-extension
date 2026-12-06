# Installation Complete! 🎉

Your PushFire Subscribers Sync extension is now active.

## Verify Installation

1. **Update a document** in your configured Firestore collection
2. **Check the logs**:
   ```bash
   firebase functions:log --only ext-pushfire-subscribers-sync-updateSubscriber
   ```
3. **Verify in PushFire**: Check your [PushFire Dashboard](https://pushfire.app/dashboard) → Subscribers

## Important Notes

- The extension only triggers on document **updates** (not creates)
- The extension calls PushFire only when the mapped data changes. For new users, create the document first, then make an update that changes at least one mapped field
- The logs show document ids and field names only, never field values

## Identity verification

If you set the **PushFire identity secret** param, call `getIdentityHash` from your app after Firebase sign-in, and pass the result to PushFire `login`:

```javascript
const getIdentityHash = httpsCallable(
  getFunctions(app, "us-central1"),
  "ext-${param:EXT_INSTANCE_ID}-getIdentityHash"
);
const { data } = await getIdentityHash(); // { externalId, identityHash }
// Log in to PushFire with data.externalId and data.identityHash.
```

The callable reads `${param:PUSHFIRE_MATCHING_COLLECTION}/<user's uid>`, refuses callers who are not signed in, and ignores any value the app sends. See the [identity verification guide](https://www.pushfire.app/docs/guides/identity-verification).

## Configuration

To update your configuration:
- **Firebase Console**: Extensions → PushFire Subscribers Sync → Reconfigure
- **Firebase CLI**: `firebase ext:configure pushfire-subscribers-sync`

## Troubleshooting

- **Not triggering?** Verify collection name matches exactly
- **Authentication errors?** Check your secret key (`pf_sk_`)
- **Field mapping issues?** Use the [Schema Builder](https://pushfire.app/extensions/firebase/schema-builder) to regenerate configuration

## Support

- 📚 [Documentation](https://www.pushfire.app/docs)
- 💬 [Contact Support](mailto:hello@pushfire.app)

---

**Ready to go!** Your subscribers will now sync automatically to PushFire. 🚀
