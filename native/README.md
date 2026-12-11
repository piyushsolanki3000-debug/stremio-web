# Stremio Lite for iPad

The `Native iOS 12 IPA` GitHub Actions workflow packages `StremioLite-V<version>.ipa`. For each new iteration, increment the patch version and the internal build number in native/Info.plist. The build uses the release version for the IPA filename, the artifact name, and the app’s version label. It builds an ARM64 device app with an iOS 12.0 deployment target, verifies the embedded framework, and ad-hoc signs both. Installation on a stock iPad requires signing the IPA and embedded framework with credentials and provisioning accepted by that device.

The IPA bundles the existing Lite interface, so Downloads opens during an offline cold launch. The build injects the native controls into the bundled copy. The published Web page stays in `lite/index.html`. The native app uses a bundled WebKit origin, so accounts previously saved against the hosted page need to sign in again.

- MP4 starts in AVPlayer and can fall back to MobileVLCKit. MKV uses MobileVLCKit when enabled. HLS uses AVPlayer.
- Smart compatibility reads source metadata, screens out identified unsupported codecs and resolutions above 1080p, and accepts lower and unlabelled resolutions. The actual codec and iPad playback performance depend on the stream.
- Downloads saves direct HTTPS MP4 and MKV files under Application Support. Resume reuses partial data when the server and iOS support it. Otherwise it restarts from the beginning. Transfers use a foreground URL session and interrupted downloads can be restarted from the list.
- Native playback feeds Lite's existing progress and Stremio sync logic. Completed downloads have an independent local checkpoint for offline playback.
- MobileVLCKit 3.7.4 provenance is pinned in `Vendor/MobileVLCKit`. The player reuses StremIOS's resume policy and asynchronous VLC teardown. The IPA includes the existing third-party and application notices.

For device acceptance, install on an ARM64 iPad mini 2 running iOS 12 and test portrait and landscape, MKV and MP4 decoding with audio and seeking, AVPlayer failure fallback, download pausing and resuming against a range-capable server, offline cold launch in airplane mode, and live Stremio login, resume and sync.
