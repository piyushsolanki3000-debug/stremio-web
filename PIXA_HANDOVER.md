# PIXA_HANDOVER.md

Last updated: `2026-12-23` (Antigravity session — Build 2 macOS pilot CI green, DMG verified, tagged `pixa-v0.7.1-build2-antigravity-rc1`; awaiting physical MacBook Air M1 acceptance)

## Current State Summary

| Field | Value |
| --- | --- |
| Repository | `piyushsolanki3000-debug/stremio-web` (**public**; user acknowledged) |
| Active branch | `antigravity/v0.7.1-build2` (pushed to `origin`; protected `pixa-native-v0.7.1` untouched) |
| Pre-Antigravity checkpoint tag | `pixa-pre-antigravity-20261223` → `c5353fd4f9624dd0d919c71a7d6c3911c0582a90` (preserved) |
| Original Codex branch / tag | `origin/pixa-native-v0.7.1` / `pixa-v0.7.1-build1` (`c5353fd4f9624dd0d919c71a7d6c3911c0582a90`) |
| Handover docs baseline commit | `664d64803f5ef32f7728a5c1b42b2e58e1a61a18` |
| Build 2 implementation commits | `ebfca5bacc8d280a3c6af5eee580947f64aec747`, `5ee854e61623cdec456b62a08938175bf2536772`, `42535c1730cf0b3168d2b54caa716eebabcf4ee4`, `1ec934d760c600f8453edcc7c4a8024954b63274` |
| Last confirmed Codex native release | `0.7.1` Build `1` (*Personalised Discovery Edition*) |
| Existing web preview release | `0.6.0` Build `1` (`origin/pixa-web-preview` → `0bcfd964c3ec2de8c5b5a1adc2dcf1878b74340e`) |
| Target release | Pixa `v0.7.1` Build `2` — *Interface Refinement Edition* (**macOS pilot RC1**, not yet labeled stable) |
| Uncommitted local Mac Codex changes | None confirmed; verified GitHub source used as baseline |
| Milestone tags | `pixa-v0.7.1-build2-antigravity-wip1` (`81e7e2b5`), `pixa-v0.7.1-build2-antigravity-rc1` (macOS RC1 on `antigravity/v0.7.1-build2`) |
| CI & DMG status | **PASS** — GitHub Actions run `51329305726` (all 4 jobs green); macOS ARM64 DMG artifact `17661796450` verified (`SHA-256: f95cac3a9f49adb457896e131eded06b952b798d5965a512f69f03fd6ca682a3`) |

## Platform Baseline & Pilot Scope

| Platform | Pinned Source SHA (`release.json`) | Bundle ID | Min OS | Cache Cap | Build 2 Status |
| --- | --- | --- | --- | --- | --- |
| macOS (ARM64, M1) | `f574b8df879f6df22c68603401af13566c445c96` | `com.stremiolite.pi.macos` | macOS `13.0` | `500 MiB` | **RC1 built & CI-verified (`Pixa-0.7.1-Build2-macOS-arm64.dmg`); ready for physical MacBook Air M1 testing** |
| iPad (ARM64, iPad mini 2) | `1bd91a13349c81c5ab6137eac2345e5e747b1be5` | `com.stremiolite.pi` | iOS `12.0` | `150 MiB` | `baseline-fixtures (ipad)` **PASS** in CI (`51329305726`); **no macOS UI leakage; not released yet** |
| iPhone (ARM64, iPhone 16) | `3b8728675f7cdac594f021449e6146b66f8c9476` | `com.stremiolite.pi.iphone` | iOS `16.0` | `300 MiB` | `baseline-fixtures (iphone)` **PASS** in CI (`51329305726`); **no macOS UI leakage; not released yet** |
| Web (static PWA) | `0bcfd964c3ec2de8c5b5a1adc2dcf1878b74340e` | Static origin | Modern browser | Browser storage | Unchanged (`v0.6.0 Build 1`) |

## Modified / Added Files (Build 2 macOS Pilot)

- `pi/search-core.js` *(new, Category A)* — ES5-compatible shared search core: query normalization, bounded TTL/LRU cache (`40` entries, `120s`), stale-response & duplicate in-flight controller, Movie/TV/Person classification, metadata formatter, relevance ranking/deduplication, and 2D keyboard grid navigation math.
- `native-release/search-test.cjs` *(new)* — Unit tests for `pi/search-core.js`.
- `native-release/mac-ui.css` *(new, Category B — macOS only)* — Pixa dark cinematic polish: `color-scheme: dark`, translucent sticky header, active nav indicator, consistent heading scale, explicit dark `<select>` controls with chevron, subtle horizontal scrollbars, zero-layout-footprint `box-shadow` poster rings preserving exact `2:3` aspect geometry, hover & `:focus-visible` states, Home/Discover/Library/Detail/Settings refinements, full-height Search workspace, Movie/TV/Person badges, loading spinner, empty/error states, and narrow-window (`680px`) safety.
- `native-release/mac-ui.js` *(new, Category B — macOS only)* — Rebinds both local and `window.runHomeSearch()` to `window.pixaSearch` with caching, stale cancellation, relevance ranking, metadata lines, Retry button, loading indicator, `Cmd+K`/`/`/Arrow/`Escape` keyboard navigation, and 2-char guard on search history.
- `native-release/release.json` *(updated)* — Bumped `build` to `"2"`, added `"edition": "Interface Refinement Edition"`; all pinned SHAs, bundle IDs, min OS versions, and cache caps preserved.
- `native-release/stage.py` *(updated)* — Stages `pi/search-core.js` across native platforms, stages `mac-ui.css`/`mac-ui.js` only on `mac`, fixes **13px vertical overlap** in `macos/SLPlaybackChrome.m` between open Subtitle/Audio/Episode/Sources panels and timeline slider (`height-160` → `height-182`), widens panel cap (`324` → `340`), adds subtle translucent `1px` border, and injects dynamic `manifest["build"]` into `pi-macos/build.sh`, `pi-phone/build.sh`, and `pi-phone/smoke.cjs`.
- `native-release/finish.py` *(updated)* — Dynamic `version / edition / build` label and macOS-only injection of `mac-ui.css` + `mac-ui.js`.
- `.github/workflows/pixa-native.yml` *(updated)* — Runs `search-test.cjs` in CI, triggers on `antigravity/v0.7.1-build2` (packaging **`mac` only** while running `baseline-fixtures` for all 3 platforms), adds `target_platform` dispatch option, and names artifacts `Pixa-v0.7.1-Build2-<platform>-ARM64`.

## Verified macOS RC1 Package Details

- **CI Workflow Run**: `51329305726` (`1ec934d760c600f8453edcc7c4a8024954b63274`) — all 4 jobs passed (`package (mac)`, `baseline-fixtures (mac)`, `baseline-fixtures (ipad)`, `baseline-fixtures (iphone)`)
- **DMG Filename**: `Pixa-0.7.1-Build2-macOS-arm64.dmg` (`20,504,208` bytes)
- **SHA-256**: `f95cac3a9f49adb457896e131eded06b952b798d5965a512f69f03fd6ca682a3` (verified in CI via `shasum -a 256 -c` and independently after download via `sha256sum -c`)
- **Verified Bundle Metadata**:
  - `CFBundleIdentifier`: `com.stremiolite.pi.macos`
  - `CFBundleShortVersionString`: `0.7.1`
  - `CFBundleVersion`: `2`
  - `LSMinimumSystemVersion`: `13.0`
  - Binary architecture: `arm64` (`lipo -archs` verified)
  - Signing & DMG checks: `codesign --verify --deep --strict` OK, `hdiutil verify` VALID
- **GitHub Actions Artifact**: `Pixa-v0.7.1-Build2-mac-ARM64` (Artifact ID `17661796450`)
- **Direct Artifact Download**: `https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51329305726/artifacts/17661796450` (CI Run: `https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51329305726`)

## Verification Results (Exact Distinction)

| Check Type | Result |
| --- | --- |
| Secret / sensitive-data scan | **PASS** — clean across docs and code files |
| Node unit tests (`sync-test.cjs`, `discovery-test.cjs`, `search-test.cjs`) | **PASS** (local & CI) |
| JS & Python syntax (`node --check`, `py_compile`) | **PASS** |
| C policy tests with ASan/UBSan (`playback-clock.c`, `battery-policy.c`) | **PASS** (local & CI) |
| Playwright/WebKit rendered fixtures (`pi-macos/smoke.cjs`, `pi/smoke.cjs`, `pi-phone/smoke.cjs`, `discovery-smoke.cjs`, `pi/sync-sql.cjs`) | **PASS** across all 3 platforms in CI run `51329305726`; macOS rendered PNGs visually inspected (`home-1100`, `library-1100`, `discover-1100`, `title-1100`, `search-people-680`, `pixa71-preferences`) |
| macOS ARM64 DMG compilation & checksum (`pi-macos/build.sh`) | **PASS** in CI run `51329305726` + independent SHA-256 check |
| Physical MacBook Air M1 testing | **NOT performed** (owner will test `Pixa-0.7.1-Build2-macOS-arm64.dmg` on physical M1 hardware before any stable promotion or iPad/iPhone/Web rollout) |

## Completed Requirements

- Security scan passed; no secrets or personal data in any commit.
- Priority 1: macOS visual/interface refinements + player menu panel overlap fix (`SLPlaybackChrome.m`) + dark `<select>` contrast fix.
- Priority 2: Shared ES5 Search core (`pi/search-core.js`) + macOS Search workspace, `runHomeSearch` rebinding, and keyboard UX.
- Priority 3: Fixed hard-coded `Build 1` checks in `stage.py`/`finish.py`/`build.sh`, fixed 13px player panel/slider overlap, and fixed `pi-macos/smoke.cjs:83` `2px` border-box poster aspect drift via zero-footprint `box-shadow` rings.
- Priority 4: Strict Category A / B separation verified via 3-platform CI (`ipad`/`iphone` baseline fixtures pass with no macOS UI leakage).
- Priority 5: Full CI verification, DMG packaging, checksum verification, handover update, RC1 tagging (`pixa-v0.7.1-build2-antigravity-rc1`), and direct pre-release DMG link published.

## Pending Requirements / Remaining Cross-Platform Rollout

1. **Physical Mac acceptance** (MacBook Air M1, 8 GB RAM): Launch, resize (`680px`→fullscreen), Home, Discover, Search (type/clear/debounce/retry/arrow keys/`Cmd+K`/`/`/`Esc`), Details, Library (including `All titles` filter dropdown), player panels (verify no overlap with timeline slider), audio/subtitles, sync, memory/battery.
2. **Future cross-platform rollout (after macOS pilot physical approval)**:
   - Wire `window.pixaSearch` UI enhancements into iPad (`iOS 12.0+`), iPhone (`iOS 16.0+`), and Web (`pixa-web-preview`).
   - Port `v0.7.0` sync scheduler + `v0.7.1` discovery policy to Web (`pixa-web-preview`).
3. **Deferred shared cloud synchronization roadmap (documented, not rewritten in this UI release)**:
   - Near-instant cross-device sync latency profiling.
   - Pending upload queue durability & retry telemetry.
   - Playback stop / background / force-close best-effort sync guarantees.
   - Offline recovery & conflict resolution edge cases.
   - Evaluating Supabase Realtime subscriptions vs. legacy iOS 12-compatible polling/long-poll alternatives.
   - Investigating missing Apple TV+ watch history records.

## Recovery Paths

- **Path A (Continue from Antigravity Build 2 RC1)**: Check out `antigravity/v0.7.1-build2` or tag `pixa-v0.7.1-build2-antigravity-rc1`.
- **Path B (Recover exact pre-Antigravity Codex state)**: Check out tag `pixa-pre-antigravity-20261223` (or `pixa-v0.7.1-build1` / `c5353fd4f9624dd0d919c71a7d6c3911c0582a90`).
