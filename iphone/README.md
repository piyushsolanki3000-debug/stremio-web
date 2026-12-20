# Stremio Lite 0.5.2 for iPhone

Version 0.5.2, build 5801, bundle ID `com.stremiolite.iphone`, deployment target iOS 16.0. The iPhone branch starts at the exact iPad Build 58 source, commit `0963ad521ab15cbedd8201688f4ef032d769d80b`. The iPhone build retains the packaged mobile web content and account logic, adds a native UIKit tab bar and safe-area layout, and integrates the original native UIKit player, AVPlayer, MobileVLCKit and native offline downloads. It uses the existing mobile web artwork and detail layouts. Content pages render locally in WKWebView.

The phone defaults to the normal source catalog, prefers 1080p and offers optional legacy iPad filtering, explicit 720p/1080p/MP4 filters, and the inherited Battery Saver filter. Compatibility depends on the actual source and device. Trailers and Extras use a separate YouTube IFrame Player API view with a bundle-based HTTPS origin. YouTube can still deny individual embeds. Intro and credits use the inherited validated source and catalog timestamps, plus an explicit native Watch Next countdown and cancellation.

## Install and renew with Sideloadly

1. Download and unzip the GitHub Actions artifact. Select `Stremio-Lite-0.5.2-iPhone-arm64.ipa` in Sideloadly on a trusted computer.
2. Connect and trust the iPhone over USB for first setup. Select the phone and your free Apple ID in Sideloadly. Keep the same bundle ID in Sideloadly on subsequent installs. Complete Apple authentication in Sideloadly.
3. Follow the phone's Developer Mode and developer trust prompts if shown. Launch Stremio Lite with the cable disconnected after installation and any required verification.
4. Free provisioning typically lasts seven days. Re-sign before expiration, for example every three or four days. Install over the existing copy using the same Apple ID, signing team and effective bundle ID to retain the app's data. Avoid uninstalling it.
5. For automatic refresh, enable the Sideloadly daemon and Wi-Fi sync for the paired phone if supported by your computer and device. Automatic refresh requires the paired computer to be available on the same network. Manual refresh remains available.

The IPA is a device-only, unencrypted package with an ad hoc signature and no embedded profile or custom entitlements. Sideloadly must replace signatures and provisioning for a stock iPhone. Actual installation, Apple ID signing and renewal require a physical device and an operator-controlled Apple ID. The CI runner has neither. Sideloadly and iOS provisioning rules can change.

## Verify on the intended iPhone

Confirm portrait navigation and both landscape orientations using the physical display. Test MP4 and MKV resume, audio and subtitle selection, skipping, Watch Next, auto-advance and return to portrait. Test copy replacement, login and retained downloads after re-signing. Live account synchronization, HDR, hardware decode and YouTube playback require device validation. Simulator output uses test metadata and generated legal media. It does not establish device codec or signing behavior.

MobileVLCKit 3.7.4 follows the pinned iPad dependency. License and source provenance are recorded in [Vendor/MobileVLCKit](../Vendor/MobileVLCKit/).


## Build 5802

The phone tab bar uses icon-only, equal-width controls with VoiceOver labels. The full-page title keeps trailers in Extras and shows a plus for titles outside the library or a tick for titles already added. Library removal posts the normal Stremio library tombstone and preserves existing progress and watched fields. A per-account cache protects recent membership changes from stale fetches, and API failure restores the previous membership. The landscape overlay uses a compact seek bar and anchors external subtitles inside the fitted video rectangle.

The library regression fixture uses a mock Stremio account to exercise failure rollback, repeat taps, server writes, stale data, page reload, re-adding, and Extras for movies and series. It does not access a live account.
