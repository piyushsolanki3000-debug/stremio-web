# Stremio Lite PI for iPhone 0.6.0 Build 1

The phone target uses iPad Build 7 source at `9c0df60c4b5718adb664057f7c5889af0582e84a`.
The frozen rollback tag is `pi-ipad-v0.6.0-build7-golden`.
[Original iPad IPA](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51075044117/artifacts/17554760768)

## Move the configuration

1. Export an ordinary personal backup from the iPad and keep the Build 7 IPA. Sync the iPad with your existing Supabase account. A configuration file does not contain Library records, playback history, or downloads.
2. To migrate saved service configuration, install the optional **iPad Build 8 Migration** IPA over Build 7 using the same signing Apple ID and effective app identifier. The iPad App Store bundle identifier remains `com.stremiolite.pi` and the build still targets iOS 12.0. Confirm the existing data and configuration are present before proceeding. Skip this build if entering configuration by hand.
3. In iPad Settings, open **Device Configuration Transfer**. Enter a unique passphrase of at least 12 characters and choose **Export Encrypted Configuration**. Save the JSON in Files or share it through AirDrop. Send the passphrase separately. This is a different file from an ordinary backup.
4. Install the **iPhone Build 1** IPA with Sideloadly. It targets ARM64 iOS 16+ and uses `com.stremiolite.pi.iphone`. Use the same effective bundle identifier and Apple ID for later renewals. Keep external backups as protection against uninstalling or changing the signing identity.
5. From iPhone onboarding, choose **Import Existing Device Configuration**, enter the transfer password and select the file. Import is intended for a fresh device before manual service setup. The app stores service configuration in its own Keychain.
6. Open **Cloud Synchronisation**, check that the pre-filled project is yours, and sign in with the existing account. Successful authentication starts an initial reconciliation; **Sync Now** is also available. The client uses the existing `public.pi_records` and `pi_push` contract, with no SQL changes.
7. Test imported add-ons in **Add-ons Manager** and the OpenSubtitles key in **Subtitles**. Sign in to OpenSubtitles again if required by that account. Delete the transfer file if it is no longer needed.

The encrypted file can carry a project URL, public Supabase key and account mapping, configured add-on manifests (including associated provider settings), TMDB key, OpenSubtitles API key, and supported preferences. It excludes Supabase passwords and sessions, optional OpenSubtitles session tokens, and Stremio and Trakt credentials. The exporter runs in the existing iPad app identity and does not access another app's sandbox. Version 1 uses CommonCrypto PBKDF2-SHA256 with a randomly generated salt, AES-256-CBC with a random IV, and HMAC-SHA256 verified before decryption.

## Physical acceptance

- Verify initial Sideloadly installation, independent launch and signing renewal. On the iPad check that the optional migration update retains app data and existing Keychain entries.
- Import a transfer file, verify it rejects a wrong password, sign into the existing Supabase account, and compare initial iPhone data to the iPad. Change a record in each direction and verify offline changes reconcile on reconnect.
- Check five-tab navigation, Downloads in Settings, Search including People, and the title-page actions around the Dynamic Island and home indicator.
- Play authorized MP4 and MKV, test subtitles/audio selection, progress and next episode, and exit landscape playback back to portrait. Try 4K, HEVC, HDR and Dolby Vision separately with compatible test sources and treat those combinations as unverified until played successfully.
- Verify downloads and offline playback, Continue Watching actions, trailers, recommendation shelves and opening a cast member from Search.

CI builds both native IPAs, checks architecture/signing/archive integrity, exercises crypto with non-production fixtures, and runs legacy regression and iPhone WebKit coverage. Browser fixtures do not establish physical playback, orientation, installation, signing renewal, battery performance or live account interoperability.
