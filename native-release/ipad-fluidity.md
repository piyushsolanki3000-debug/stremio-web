# Project Fluidity · iPad v0.7.1 Build 4

- Last verified downloadable source: Build 2 `40c2763668026447047b6a3e0a5cb0669c3d9a63`, [IPA](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51549755548/artifacts/17753076328), rollback `pixa-ipad-v0.7.1-build2-rollback`.
- Build 3 code `0a8f5f7cc5774be843bda70581d2baaa1e4e12d7` passed WebKit regression. Its packaging job was cancelled, so Build 4 carries forward its source without treating it as a verified IPA. Source checkpoint `pixa-ipad-fluidity-baseline`.
- Legacy comparison: `pre-independence-stable-ipad-v0.5.2-build59` at `139793ce066c9c920962e3cf5859bf967771bae3`. The exact icon is extracted from this tag. Its native build targets iOS 12 ARM64 through the original UIKit shell and MobileVLCKit.

## Source findings and implementation

| Phase | Status |
| --- | --- |
| 0 Recovery | Build 2 package and Build 3 source identified and preserved. Build 4 has a separate iPad CI branch. |
| 1 Comparison | The v0.5.2 shell assigned artwork URLs directly when its IntersectionObserver admitted an image. Pixa validates native cache payloads and delivers encoded data across the WebKit bridge. Build 3 also limited the artwork queue to two jobs and released off-screen image sources against its decoded budget. These are source findings. Their contribution to the reported 20-second startup has not been timed on an A7. |
| 2 Artwork | Restored four artwork jobs, retained near-viewport image sources, and gave filmography cards explicit image geometry. The existing native cache remains 300 MiB on disk with 1 MiB of encoded in-memory cache. The shell retains its 24 MiB soft estimate for decoded artwork and releases off-screen artwork under memory pressure. Source validation and Base64 transport remain. Strict LRU and measured queue tuning are outstanding. |
| 3 Startup | Carries forward the persisted catalogue and recommendation caches and Home retention from Build 3. Adds artwork load counters, first tracked artwork timing and estimated decoded high-water instrumentation. A complete independent Home snapshot and the full launch timing breakdown remain outstanding. |
| 4 History and completion | Stores completion against the actual episode, ignores stale offsets with completion evidence, handles same-session sequence order, and applies continuous-play guards to credit and end thresholds. The historical repair supports preview, verified episode mapping, a journal, compare-and-swap and undo. No bulk repair runs silently. Records without reliable evidence remain uncertain. |
| 5 Dismissal | On native close, the app lets the underlying page handle progress and teardown before dismissing the native overlay. A token guard and timeout cover a failed callback. Physical native/custom transition validation is pending. |
| 6–8 Navigation and Home | Top icon navigation and selector, unified genre and decade rails, horizontal Collections, unified recommendations and removal of the unwanted episode shelf. Smart Filters remain absent. |
| 9 Recommendations | Up to ten eligible rotating seeds feed contextual shelves. The number of visible shelves depends on data and diversity. Historical activity and recommendation-language rules carry forward. |
| 10 Thermal | Player engines and decoder settings are unchanged. Existing player request protections carry forward. Comparable thermal and battery traces are still required. |
| 11 Icon | Packaging extracts the exact source icon from the v0.5.2 rollback tag. |
| 12–13 Tests and packaging | Use the iPad-only Actions pipeline. Browser fixtures and policy tests are distinct from physical iOS 12 and Sideloadly acceptance. |

The release brief groups requirements by phase. The separate numbered list of 69 original observations was unavailable, so the table tracks the supplied phases.

## Owner acceptance

1. Export a personal-data backup and retain the previous IPA. Upgrade in place with the same Sideloadly signing identity and bundle identifier. Verify account/configuration, Library, downloads, history, preferences and resume positions.
2. Compare v0.5.2 and Build 4 on the same iPad with cold, warm and offline launches. Record first artwork, visible artwork completion and artwork reappearance after deep scrolling, tab switches, filmography, details and playback. Repeat in portrait and landscape.
3. With an isolated profile, complete a finale, reopen the app, and check the completed progress bar and Continue Watching. Test a seek near the end, explicit unwatched, legitimate replay, and two-device sync in both orders. Review reconciliation before applying it and verify undo.
4. Compare compatible H.264 playback at the same brightness and resolution. Record thermal behaviour and battery use. Exercise both players, MP4, MKV, audio tracks, subtitles, skip and next episode, controls and direct dismissal.
