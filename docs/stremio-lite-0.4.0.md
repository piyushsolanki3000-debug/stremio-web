# Stremio Lite v0.4.0

The native iPad build uses build number 53, bundle identifier `com.stremiolite.legacy` and a minimum deployment target of iOS 12.0. The target device is iPad mini 2 on iOS 12.5.8. The package uses the existing signing workflow.

## Release notes

- UIKit now draws the playback surface controls, timeline, gestures, caption overlay, source picker, track menus, episode selector and Watch Next. WebKit remains the browser and handles the existing account, source, subtitle discovery, recommendations and synchronization logic. Its view is hidden while UIKit owns playback.
- The timeline keeps the drag target until the player acknowledges the seek. AVPlayer cancels superseded seeks. VLC serializes in-flight seeks and retains only the latest queued target. Native Skip Intro seeks directly and Skip Credits forwards the confirmed playback time into the existing completion and transition flow.
- Episode cards retain saved progress and update when the player closes. Season 0 can resolve from episode identifiers. Specials appear last and use TMDB stills, provider episode art, or the series backdrop.
- Battery Efficiency keeps the five-bar graph, per-version totals and detailed history. It also records engine totals, bridge message counts, UIKit status and VideoToolbox capability where available.

## Battery investigation

| Version or reference | Observed consumption |
|---|---:|
| Original Stremio Lite | 20.0%/hour |
| v0.3.43 | 14.9%/hour |
| v0.3.46 | 19.4%/hour |
| StremIOS | 12.0%/hour |

The v0.3.46 measurements cover 59 combined unplugged minutes. The rate is 4.5 percentage points per hour higher than v0.3.43, about 30% relative. The sessions used different files, brightness levels and eligible measurement intervals. Their native CPU-time readings correspond to about 17% and 15% of one core on average. Those readings exclude WebKit subprocesses. The displayed and dropped frame counts do not identify the selected decoder.

The v0.3.43 to v0.3.46 comparison found the same VLC initialization, requested acceleration mode and network buffer. v0.3.46 reduced some hidden browsing work, but native clock ticks still crossed into WebKit at up to 2.5 per second and ran JavaScript player work. Diagnostic aggregation also changed which intervals enter the daily rate. The available measurements cannot isolate the contribution of either change. The Lite and StremIOS provenance both pin MobileVLCKit 3.7.4 with ARM64 SHA-256 `f6e419aac2bfec8854792165772a2fe9af6a0ad121cac4eda05d70983334968b`. StremIOS uses a native interface and a 1.5-second VLC network buffer. Lite keeps its existing 2-second buffer to avoid confounding the first architecture comparison with a buffering change.

The UIKit build sends routine progress to WebKit at most every two seconds and retains immediate lifecycle and seek events. AVPlayer displays video through AVPlayerLayer. The existing MP4 and MKV selection and fallback rules still choose the engine. VideoToolbox capability describes device support. The public engine APIs available here do not identify the decoder for each active stream, so actual hardware or software use remains unverified. WebKit process energy, CPU and memory also require profiling outside the app.

## Acceptance checklist

| Area | Evidence and follow-up |
|---|---|
| Packaging | The iOS 12 build checks the archive, executable, MobileVLCKit, signing, and deployment target. GitHub Actions downloads the artifact again and hashes the IPA. |
| Seek | Bridge fixtures cover reversed acknowledgements and repeated seek requests. Verify frame and timestamp behavior while dragging and releasing repeatedly on both native engines. |
| Intro and credits | Fixtures cover a first intro tap with hidden controls through the legacy overlay and the UIKit Skip Credits bridge. Verify both native buttons with controls visible and hidden on the iPad. |
| Episodes and artwork | Fixtures cover progress, season ordering, Season 0 identifier fallback, artwork priority, and closing the player. Check actual provider artwork, switching episodes, and correct resume after automatic transitions on the device. |
| Tracks, sources and gestures | Browser fixtures exercise subtitle timing, appearance and audio selection. Device checks should cover the native menus, external and embedded tracks, optional audio synchronization, source fallback, brightness, volume and landscape rotation. |
| Sync, Watch Next and downloads | Existing account and download data paths remain in use. Verify live two-device synchronization, movie credits, automatic next episode, and offline transitions with the installed IPA. |
| Upgrade | Bundle ID, signing workflow and existing storage keys are retained. Verify installing over v0.3.46 and confirm login, preferences, progress, downloads and accumulated battery history survive. |
| Resources | Verify retired decoders release memory after repeated source and episode changes. Collect same-device energy runs for each engine with fixed brightness, network, subtitle settings, and equivalent 1080p content. |

The first objective is to recover the v0.3.43 rate of 14.9%/hour. The primary target is approximately 12%/hour, with 10%/hour as a stretch target. A device run is required before claiming any of them.
