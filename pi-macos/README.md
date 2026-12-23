# Stremio Lite PI 0.6.0 Build 1 for macOS

This target retains the AppKit/WKWebView, AVPlayer, bundled VLCKit and download engine of native Mac Build 58.3 (`4ad034fe6f1cb4965adfe05988afbf39c1846e44`). It uses the PI shell, personal data and transfer format from iPhone Build 5 (`3b8728675f7cdac594f021449e6146b66f8c9476`). iPhone Build 4 is the explicitly owner-tested baseline preserved by `pi-iphone-v0.6.0-build4-golden`. The iPad Golden tag remains `pi-ipad-v0.6.0-build7-golden`.

## Install and restore

1. Mount the DMG and drag **Stremio Lite PI** to Applications. It can coexist with Stremio Lite. The PI bundle identifier is `com.stremiolite.pi.macos`, and its local SQLite database lives under your user Application Support directory in a folder named for that identifier.
2. This is an ad-hoc signed ARM64 app for macOS 13 or later. If macOS blocks first launch and you trust the verified artifact, follow the specific app approval offered in **System Settings → Privacy & Security**. No notarization is included.
3. In **Settings → Device Configuration Transfer**, enter the transfer password, then pick the encrypted iPad Build 8 or iPhone PI configuration file. Review the categories before applying. Existing service conflicts require opt-in replacement. An existing Mac cloud account is kept. An ordinary personal backup is a different file.
4. For a new Mac setup, sign in to the same Supabase project and account in **Cloud Synchronisation**. Confirm the project URL before entering credentials. Initial reconciliation uses the existing `pi_records` and `pi_push` schema. No SQL migration is needed. The transfer excludes authentication sessions. If needed, authenticate OpenSubtitles separately.
5. Confirm that Library and resume records appear before testing two-way sync. Downloaded video files are local to each device.

## Physical Mac checklist

- Verify launch, native window resize/fullscreen and return to the previous scroll position.
- Import an existing encrypted configuration. Reopen PI and confirm Keychain persistence, then check restore and two-way sync with an existing account.
- Verify Home direct resume and Library title-page navigation using the same record.
- Play authorized MP4 and MKV sources, switch audio and subtitles, verify captions with controls shown/hidden, episode selection, cursor hiding, seeking, and playback exit.
- Verify the quality offered for your display and codec. Treat 4K, HEVC, HDR and Dolby Vision combinations as unverified until played successfully. Verify trailers, downloads, and offline playback.
- Check memory, battery and artwork reuse on the MacBook Air M1. Artwork diagnostics cover the PI poster pipeline. WebKit handles decoded images and some legacy landscape, trailer and hero paths through its own caches.

Browser fixtures use synthetic data. Native smoke checks are available only when the runner provides an ARM64 GUI session. CI does not use production credentials.
