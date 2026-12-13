# Stremio Lite v0.4.1

UIKit owns playback on iPad. The native package uses build 54, bundle identifier `com.stremiolite.legacy`, the existing signing process, and an iOS 12.0 minimum deployment target.

## Changes

- The timeline restores the 7-point track and 16-point thumb from the v0.3.46 reference. The touch target remains 56 points tall. Elapsed and total time align with the track, and scrubbing previews stay visible until native confirmation.
- Previous, next, play, pause, ten-second seek, subtitle, audio, episode and source controls use monochrome vector paths based on the web player. The playback surface and gestures remain native.
- Compact panel rows show the active track or source, wrap long metadata, and keep the panel header clear of the scrollable content. Subtitle controls expose track choices, font size, background, vertical position, delay, and Auto Sync. Episode cards show thumbnails, current episode state, and individual progress.
- Loading artwork preserves its aspect ratio, prefers landscape backdrops, and survives the handoff from source discovery to playback. The transport controls stay hidden until playback is ready. Cancel and manual source selection remain accessible while loading.
- Routine playback bridge messages are spaced five seconds apart. Seek, close and completion events keep their immediate delivery, the credits threshold can send a progress update between routine messages, and native button actions carry the latest confirmed timestamp. Identical panel and configuration updates are skipped.

## Battery and dropped pictures

The v0.4.0 sample reported 13.2% per hour at significantly lower brightness over about 14 minutes. Over a run that short, a single displayed battery percentage point changes the hourly estimate by about 4.3 percentage points. The reading is useful as an observation. A controlled run is needed to compare versions.

VLC recorded 119 lost pictures and 19,064 displayed pictures, a reported picture loss share of approximately 0.62%. The available session totals cannot identify when the losses occurred or whether they came from startup, a seek, stream delivery, or sustained decoding. v0.4.1 records the picture loss share and a counter sampled at playback readiness alongside the final count. It uses the existing diagnostics checkpoints. VideoToolbox capability remains distinct from actual decoder use, which remains unverified. The VLC and AVPlayer engines, quality preferences, and streaming buffers retain their existing settings.

## Implementation and acceptance checklist

| Area | Verification |
|---|---|
| Timeline and icons | Checked layout and icon paths against v0.3.46. Native code defines independent track and touch sizes. Verify spacing, touch response and repeated forward and backward seeks on iPad mini 2. |
| Subtitle and audio panels | Automated bridge checks cover compact subtitle menus, setting changes, and only real audio tracks with selected state. Verify first and last rows are fully visible after scrolling. |
| Episodes and sources | Automated checks cover wrapping row models, progress values, current source, Specials order and artwork fallback. Verify the rendering and manual source changes on the device. |
| Loading | The code hides transport controls and retains the loading artwork in the native preflight handoff. Verify artwork sizing and cancel during a slow load on the device. |
| Playback and sync | Regression fixtures cover stale seek acknowledgements, skip actions, cross-episode progress, title return and offline playback handoff. Verify first-tap skips, automatic transitions and live two-device sync with the installed IPA. |
| Packaging and upgrade | CI validates the ARM64 executable, framework, signing, iOS minimum and uploaded archive. Verify an in-place install over v0.4.0 retains account data, preferences, downloads, watch history and battery statistics. |
| Energy and decoding | Compare the same 1080p source at fixed brightness, network, and subtitle settings. Verify frame loss, sustained energy and decoder behavior on hardware. |
