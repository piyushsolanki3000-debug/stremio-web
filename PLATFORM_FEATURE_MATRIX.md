# PLATFORM_FEATURE_MATRIX.md

Baseline snapshot: Native `v0.7.1 Build 1` (`c5353fd4f9624dd0d919c71a7d6c3911c0582a90`) and Web Preview `v0.6.0 Build 1` (`0bcfd964c3ec2de8c5b5a1adc2dcf1878b74340e`).

Legend: **Yes** = supported in code/CI | **Partial** = limited or platform-constrained | **No** = not supported | **Pending** = implemented, physical verification pending

## Category A — Shared Functionality

| Feature | iPad (iOS 12+) | iPhone (iOS 16+) | macOS (ARM64) | Web Preview (v0.6.0) |
| --- | --- | --- | --- | --- |
| Library, watch history, watched/liked status | Yes (SQLite) | Yes (SQLite) | Yes (AppKit/SQLite) | Yes (`pixaStorage` / origin-scoped) |
| Continue Watching (Home direct resume) | Yes | Yes | Yes | Yes |
| Continue Watching (Library) | Title page (`quickResume:false`) | Portrait title links | Portrait title links | Title page |
| Playback progress + pending upload queue | Yes (local SQLite) | Yes (local SQLite) | Yes (local SQLite) | Partial (browser storage; evictable) |
| Cloud sync (`pi_records` + `pi_push`, CAS merge) | Yes | Yes | Yes | Yes (needs CORS) |
| Coalesced scheduler + foreground refresh + pause/exit checkpoints | Yes (v0.7.0+) | Yes (v0.7.0+) | Yes (v0.7.0+) | No (still v0.6.0 base) |
| Supabase Realtime subscriptions | No | No | No | No |
| Regional discovery default (`US`), language eligibility, seed exclusions | Yes (v0.7.1+) | Yes (v0.7.1+) | Yes (v0.7.1+) | No (still v0.6.0 base) |
| Provider vs. original network catalogue separation | Yes (v0.7.1+) | Yes (v0.7.1+) | Yes (v0.7.1+) | No (still v0.6.0 base) |
| Bounded calendar & loaded-title provider filter | Yes (v0.7.1+) | Yes (v0.7.1+) | Yes (v0.7.1+) | No |
| Shared search core (`pi/search-core.js`: cache, stale cancel, ranking, grid nav) | Staged (UI rollout pending) | Staged (UI rollout pending) | Yes (Build 2 pilot UI) | Pending |
| Collections / playlists | Yes | Yes | Yes | Yes |
| Personal data backup / restore | Yes | Yes | Yes | Yes |
| Encrypted device config transfer | Export | Import & Export | Import & Export | Import |
| OpenSubtitles & metadata | Yes | Yes | Yes | Partial (subject to browser CORS) |
| Mandatory Stremio / Trakt accounts | No (optional only) | No (optional only) | No (optional only) | No (optional only) |

## Category B — Platform-Specific Functionality

| Feature | iPad (iPad mini 2) | iPhone (iPhone 16) | macOS (M1) | Web Preview |
| --- | --- | --- | --- | --- |
| Primary / fallback player | AVPlayer + MobileVLCKit 3.7.4 | AVPlayer + MobileVLCKit 3.7.4 | AVPlayer + bundled VLCKit | Browser `<video>` only |
| MKV playback | Yes (MobileVLCKit) | Yes (MobileVLCKit) | Yes (VLCKit) | Partial (browser/codec dependent, no remuxer) |
| Resolution / codec caps | >1080p screened out, H.264 HW preferred | Modern native caps | Display/codec dependent (4K/HEVC/HDR unverified) | Browser/HW dependent |
| Multiple audio tracks & subtitle delay | Yes | Yes | Yes | Partial (audio tracks browser-dependent) |
| Local downloads queue | Yes (foreground URLSession) | Yes | Yes | Partial (direct browser file link only) |
| Keychain credential isolation | Yes | Yes | Yes | No (browser storage) |
| Artwork disk cache cap & diagnostics | `150 MiB` + Settings card | `300 MiB` + Settings card | `500 MiB` (AppKit pipeline) | Browser cache / Service Worker |
| Approved Pixa icon & launch branding | Yes | Yes | Yes | Yes (favicon, touch, maskable PWA) |
| Packaging format | Sideloadly ARM64 IPA (ad-hoc) | Sideloadly ARM64 IPA (ad-hoc) | ARM64 DMG (ad-hoc, unnotarized) | Static PWA bundle |
| Offline cold launch | Yes (bundled shell + local DB) | Yes (bundled shell + local DB) | Yes (bundled shell + local DB) | Partial (after initial online visit via SW) |
| Physical-device verification (v0.7.1) | Pending | Pending | Pending | Pending (iOS 12 Safari unverified) |

## Known Cross-Platform Limitations

- No cross-platform build currently uses Supabase Realtime; all native platforms use the coalesced REST/RPC scheduler.
- Web Preview (`pixa-web-preview`) is still at `v0.6.0 Build 1` and does **not** yet include the `v0.7.0` sync scheduler or `v0.7.1` personalised discovery overlays.
- Downloaded video files are strictly local to each device and are never cloud-synced.
- Encrypted configuration transfers intentionally exclude authentication sessions; OpenSubtitles must be re-authenticated per device if needed.
