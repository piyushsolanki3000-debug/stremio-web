# CHANGELOG.md

## RC1 (macOS Pilot — Pending Physical M1 Testing) — `v0.7.1 Build 2` — Interface Refinement Edition (`antigravity/v0.7.1-build2`)

- Tag: `pixa-v0.7.1-build2-antigravity-rc1` (branched from `pixa-pre-antigravity-20261223` / `c5353fd4f9624dd0d919c71a7d6c3911c0582a90`; `pixa-native-v0.7.1` untouched)
- CI run `51329305726` (all 4 jobs passed on code commit `1ec934d760c600f8453edcc7c4a8024954b63274`):
  - `package (mac)`: Artifact `17661796450` (`Pixa-0.7.1-Build2-macOS-arm64.dmg`, `20,504,208` bytes, SHA-256 `f95cac3a9f49adb457896e131eded06b952b798d5965a512f69f03fd6ca682a3`)
  - `baseline-fixtures (mac)`, `baseline-fixtures (ipad)`, `baseline-fixtures (iphone)`: all **PASS**
- **macOS pilot changes**:
  - Added shared ES5 search core (`pi/search-core.js`) with bounded TTL/LRU caching, stale-response/duplicate request cancellation, Movie/TV/Person classification, metadata formatting, relevance ranking/deduplication, and 2D keyboard grid navigation math (`native-release/search-test.cjs`).
  - Added macOS-only visual polish (`native-release/mac-ui.css`): Pixa dark palette tokens (`color-scheme: dark`), translucent sticky header, active nav indicator, consistent heading hierarchy, dark `<select>` controls with chevron, subtle horizontal scrollbars, zero-layout-footprint `box-shadow` poster rings preserving exact `2:3` aspect ratios (`pi-macos/smoke.cjs:83` & `:110`), hover/`focus-visible` states, refined Home/Discover/Library/Detail/Settings polish, spacious Search workspace, and narrow-window (`680px`) overflow protection.
  - Added macOS-only Search UX (`native-release/mac-ui.js`): rebinds both local and `window.runHomeSearch` to cached/deduped/ranked search, Movie/TV/Person badges & year/rating metadata, loading spinner, empty state, Retry button, guarded recent-search history, and `Cmd+K`/`/`/Arrow/`Escape` keyboard navigation.
  - Fixed **13px vertical overlap** in `macos/SLPlaybackChrome.m` between open Subtitle/Audio/Episode/Sources panels and timeline slider (`height-160` → `height-182`), widened panel max width (`324` → `340`), and added subtle translucent panel border.
  - Updated `native-release/release.json`, `stage.py`, `finish.py`, and `.github/workflows/pixa-native.yml` for `v0.7.1 Build 2` with dynamic build-number checks and macOS-only pilot packaging on `antigravity/v0.7.1-build2`.
- **Verification**: Unit tests (`sync-test.cjs`, `discovery-test.cjs`, `search-test.cjs`), C ASan/UBSan tests, WebKit rendered fixtures across `mac`/`ipad`/`iphone`, `Info.plist` (`0.7.1`, build `2`, `com.stremiolite.pi.macos`, minOS `13.0`), `arm64` binary/codesign/`hdiutil verify`, and SHA-256 verification all **PASS**. Physical MacBook Air M1 testing pending.

## `v0.7.1 Build 1` — Personalised Discovery Edition (`2026-12-23`)

- Tag: `pixa-v0.7.1-build1` → `c5353fd4f9624dd0d919c71a7d6c3911c0582a90` (branch `pixa-native-v0.7.1`)
- CI run `51288148801` (all 6 jobs passed): iPad `17643960613`, iPhone `17642927459`, macOS `17642698306`. Physical acceptance pending.
- Highlights (from Git history & `native-release/README.md`):
  - Added shared catalogue policy, native discovery, personal library, and sync fields (`pi/discovery-core.js`, `pi/discovery-ui.js`).
  - Replaced hard-coded India (`IN`) discovery queries with configurable region (`US` default) via `pixaRegion()`.
  - Separated region-specific TMDB/JustWatch provider availability from original network catalogue queries.
  - Filtered recommendation candidates and learning seeds by original-language eligibility while keeping user-owned records and manual search unrestricted.
  - Bounded historical missing-language recovery, added calendar date browsing for saved titles, and added loaded-title provider filtering.
  - Kept discovery overrides reversible, made Library dashboard default, prevented stale discovery responses after policy changes, and kept all changes within the existing `pi_records` / `pi_push` schema (no SQL migration).

## `v0.7.0 Build 1` — Pixa Unified Native Edition (`2026-12-23`)

- Tag: `pixa-v0.7.0-build1` → `884c50ff115804965dc2bdc3ba1ae96ea075e35e` (branch `pixa-native-v0.7.0`)
- CI run `51283305084`: iPad `17641194689`, iPhone `17639949579`, macOS `17641287434`. Physical acceptance pending.
- Highlights:
  - Unified native release overlay (`native-release/`) assembling iPad, iPhone, and macOS from pinned platform baselines.
  - Rebranded native apps to **Pixa — Your Personal Media Hub** with approved icon, launch screen labels, About card, and AppKit menu branding.
  - Added coalesced cloud sync scheduler, foreground refresh, pause/exit playback checkpoints, and battery-session preservation.
  - Expanded artwork `NSURLCache` disk caps (`150`/`300`/`500 MiB`) with shared diagnostics.
  - Published verified SHA-256 package checksums.

## `v0.6.0 Build 1` — Pixa Web Preview (`2026-12-23`, separate branch)

- Branch: `pixa-web-preview` → `0bcfd964c3ec2de8c5b5a1adc2dcf1878b74340e`
- CI run `51273667973`: artifact `17637032830` (`pixa-web-v0.6.0-build1`).
- Isolated static PWA built from PI desktop shell + original browser player with approved Pixa branding, offline page, service worker, encrypted transfer import, and five-tab mobile navigation.

## Earlier Project Independence & Legacy Baselines

- **macOS PI `v0.6.0 Build 1`**: `f574b8df879f6df22c68603401af13566c445c96` (`pi-macos-v0.6.0-build1-rollback`)
- **iPhone PI `v0.6.0 Build 5`**: `3b8728675f7cdac594f021449e6146b66f8c9476` (`pixa-native-iphone-build5-baseline`)
- **iPhone PI `v0.6.0 Build 4` (golden)**: `094f60a9be5e13682c7e868b363f71797f1f8db5` (`pi-iphone-v0.6.0-build4-golden`)
- **iPad PI `v0.6.0 Build 8` (migration utility)**: `1bd91a13349c81c5ab6137eac2345e5e747b1be5` (`pixa-native-ipad-build8-baseline`)
- **iPad PI `v0.6.0 Build 7` (golden)**: `9c0df60c4b5718adb664057f7c5889af0582e84a` (`pi-ipad-v0.6.0-build7-golden`)
- **Pre-Independence iPad `v0.5.2 Build 59`**: `139793ce066c9c920962e3cf5859bf967771bae3` (`pre-independence-stable-ipad-v0.5.2-build59`)
- **Pre-Web Stremio Lite stable**: `c4c8bde5332289676ee9d9114259fc4969057d1f` (`pixa-preweb-stremio-lite-stable`)
