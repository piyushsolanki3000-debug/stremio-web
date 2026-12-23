# PIXA_HANDOVER.md

Last updated: `2026-12-23` (Antigravity session — Build 2 macOS pilot implemented & locally verified; blocked on GitHub push permission to trigger CI DMG compilation)

## Current State Summary

| Field | Value |
| --- | --- |
| Repository | `piyushsolanki3000-debug/stremio-web` (**public**; user acknowledged) |
| Active branch | `antigravity/v0.7.1-build2` (local only — push returned HTTP 403 from remote agent proxy) |
| Pre-Antigravity checkpoint tag | `pixa-pre-antigravity-20261223` → `c5353fd4f9624dd0d919c71a7d6c3911c0582a90` (local annotated tag) |
| Original Codex branch / tag | `origin/pixa-native-v0.7.1` / `pixa-v0.7.1-build1` (`c5353fd4f9624dd0d919c71a7d6c3911c0582a90`) |
| Handover docs commit | `664d64803f5ef32f7728a5c1b42b2e58e1a61a18` |
| Build 2 implementation commit | `ebfca5bacc8d280a3c6af5eee580947f64aec747` |
| Last confirmed Codex native release | `0.7.1` Build `1` (*Personalised Discovery Edition*) |
| Existing web preview release | `0.6.0` Build `1` (`origin/pixa-web-preview` → `0bcfd964c3ec2de8c5b5a1adc2dcf1878b74340e`) |
| Target release | Pixa `v0.7.1` Build `2` — *Interface Refinement Edition* (**macOS pilot first**) |
| Uncommitted local Mac Codex changes | None confirmed; verified GitHub source used as baseline |
| Local progress tag | `pixa-v0.7.1-build2-antigravity-wip1` (created on docs commit; **do not** tag `rc1` until macOS DMG CI build succeeds) |
| Push / CI status | **Blocked (HTTP 403)**: remote agent GitHub proxy denied push to `piyushsolanki3000-debug/stremio-web` (repository is not attached to a project resource). User account itself reports `admin: true, push: true`. |

## Platform Baseline & Pilot Scope

| Platform | Pinned Source SHA (`release.json`) | Bundle ID | Min OS | Cache Cap | Build 2 Status |
| --- | --- | --- | --- | --- | --- |
| macOS (ARM64, M1) | `f574b8df879f6df22c68603401af13566c445c96` | `com.stremiolite.pi.macos` | macOS `13.0` | `500 MiB` | **Pilot implemented & staged locally (`v0.7.1 Build 2`); awaiting CI DMG build** |
| iPad (ARM64, iPad mini 2) | `1bd91a13349c81c5ab6137eac2345e5e747b1be5` | `com.stremiolite.pi` | iOS `12.0` | `150 MiB` | Shared `pi/search-core.js` verified to stage cleanly; **no macOS UI leakage; not released** |
| iPhone (ARM64, iPhone 16) | `3b8728675f7cdac594f021449e6146b66f8c9476` | `com.stremiolite.pi.iphone` | iOS `16.0` | `300 MiB` | Shared `pi/search-core.js` verified to stage cleanly; **no macOS UI leakage; not released** |
| Web (static PWA) | `0bcfd964c3ec2de8c5b5a1adc2dcf1878b74340e` | Static origin | Modern browser | Browser storage | Unchanged (`v0.6.0 Build 1`) |

## Modified / Added Files (Build 2 Implementation `ebfca5bac`)

- `pi/search-core.js` *(new, Category A)* — ES5-compatible shared search core: query normalization, bounded TTL/LRU cache (`40` entries, `120s`), stale-response & duplicate in-flight controller, Movie/TV/Person classification, metadata formatter, relevance ranking/deduplication, and 2D keyboard grid navigation math.
- `native-release/search-test.cjs` *(new)* — Unit tests for `pi/search-core.js`.
- `native-release/mac-ui.css` *(new, Category B — macOS only)* — Pixa dark cinematic polish: translucent sticky header, active nav indicator, consistent heading scale, subtle horizontal scrollbars, hover & `:focus-visible` states, Home/Discover/Library/Detail/Settings refinements, full-height Search workspace, Movie/TV/Person badges, loading spinner, empty/error states, narrow-window (`680px`) safety, exact 2:3 poster aspect preservation.
- `native-release/mac-ui.js` *(new, Category B — macOS only)* — Wires `runHomeSearch()` to `window.pixaSearch` with caching, stale cancellation, relevance ranking, metadata lines, Retry button, loading indicator, `Cmd+K`/`/`/Arrow/`Escape` keyboard navigation, and 2-char guard on search history.
- `native-release/release.json` *(updated)* — Bumped `build` to `"2"`, added `"edition": "Interface Refinement Edition"`; all pinned SHAs, bundle IDs, min OS versions, and cache caps preserved.
- `native-release/stage.py` *(updated)* — Stages `pi/search-core.js` across native platforms, stages `mac-ui.css`/`mac-ui.js` only on `mac`, fixes **13px vertical overlap** in `macos/SLPlaybackChrome.m` between open Subtitle/Audio/Episode/Sources panels and timeline slider (`height-160` → `height-182`), widens panel cap (`324` → `340`), adds subtle translucent `1px` border, and injects dynamic `manifest["build"]` into `pi-macos/build.sh`, `pi-phone/build.sh`, and `pi-phone/smoke.cjs`.
- `native-release/finish.py` *(updated)* — Dynamic `version / edition / build` label and macOS-only injection of `mac-ui.css` + `mac-ui.js`.
- `.github/workflows/pixa-native.yml` *(updated)* — Runs `search-test.cjs` in CI, triggers on `antigravity/v0.7.1-build2` (packaging **`mac` only** while running `baseline-fixtures` for all 3 platforms), adds `target_platform` dispatch option, and names artifacts `Pixa-v0.7.1-Build2-<platform>-ARM64`.

## Verification Results (Exact Distinction)

| Check Type | Result |
| --- | --- |
| Secret / sensitive-data scan | **PASS** — clean across all 6 docs and 8 code files |
| Node unit tests (`sync-test.cjs`, `discovery-test.cjs`, `search-test.cjs`) | **PASS** |
| JS & Python syntax (`node --check`, `py_compile`) | **PASS** |
| C policy tests with ASan/UBSan (`playback-clock.c`, `battery-policy.c`) | **PASS** |
| `stage.py` + `bundle-lite.py` + `adapt.py` + `pixa-finish.py` (`mac`, `ipad`, `iphone`) | **PASS** — `mac` has `v0.7.1 build 2`, `com.stremiolite.pi.macos`, `minOS 13.0`, `mac-ui CSS: True`; `ipad`/`iphone` have `minOS 12.0`/`16.0`, `mac-ui CSS: False` |
| Playwright/WebKit rendered fixtures (`pi-macos/smoke.cjs`, `discovery-smoke.cjs`) | **Pending CI** (`playwright-core` not preinstalled in VM) |
| macOS ARM64 DMG compilation (`pi-macos/build.sh`) | **Blocked** pending GitHub push so CI runner `macos-26-intel` can build `Pixa-0.7.1-Build2-macOS-arm64.dmg` |
| Physical MacBook Air M1 testing | **NOT performed** (owner will test after DMG is built) |

## Completed Requirements

- Security scan passed; no secrets or personal data in any commit.
- Priority 1: macOS visual/interface refinements + player menu panel overlap fix (`SLPlaybackChrome.m`).
- Priority 2: Shared ES5 Search core (`pi/search-core.js`) + macOS Search workspace & keyboard UX.
- Priority 3: Fixed hard-coded `Build 1` checks in `stage.py`/`finish.py`/`build.sh` and fixed 13px player panel/slider overlap.
- Priority 4: Strict Category A / B separation verified via 3-platform staging (`ipad`/`iphone` untouched by macOS UI).
- Priority 5: Local unit, syntax, staging, and ASan/UBSan C tests passed.

## Pending Requirements / Remaining Cross-Platform Rollout

1. **Push & build macOS DMG**: Grant/attach `piyushsolanki3000-debug/stremio-web` to a project (or push from local Mac), then run `.github/workflows/pixa-native.yml` on `antigravity/v0.7.1-build2`. Download `Pixa-v0.7.1-Build2-mac-ARM64` (`Pixa-0.7.1-Build2-macOS-arm64.dmg`), verify `Info.plist` (`0.7.1`, build `2`, `com.stremiolite.pi.macos`), inspect rendered fixtures, and create annotated tag `pixa-v0.7.1-build2-antigravity-rc1`.
2. **Physical Mac acceptance** (MacBook Air M1, 8 GB RAM): Launch, resize (`680px`→fullscreen), Home, Discover, Search (type/clear/debounce/retry/arrow keys/`Cmd+K`/`/`/`Esc`), Details, Library, player panels (verify no overlap with timeline slider), audio/subtitles, sync, memory/battery.
3. **Future cross-platform rollout (after macOS pilot approval)**:
   - Wire `window.pixaSearch` UI enhancements into iPad (`iOS 12.0+`), iPhone (`iOS 16.0+`), and Web (`pixa-web-preview`).
   - Port `v0.7.0` sync scheduler + `v0.7.1` discovery policy to Web (`pixa-web-preview`).
4. **Deferred shared cloud synchronization roadmap (documented, not rewritten in this UI release)**:
   - Near-instant cross-device sync latency profiling.
   - Pending upload queue durability & retry telemetry.
   - Playback stop / background / force-close best-effort sync guarantees.
   - Offline recovery & conflict resolution edge cases.
   - Evaluating Supabase Realtime subscriptions vs. legacy iOS 12-compatible polling/long-poll alternatives.
   - Investigating missing Apple TV+ watch history records.

## Recovery Paths

- **Path A (Continue from Antigravity Build 2)**: Check out `antigravity/v0.7.1-build2` (implementation commit `ebfca5bacc8d280a3c6af5eee580947f64aec747` + this handover commit).
- **Path B (Recover exact pre-Antigravity Codex state)**: Check out tag `pixa-pre-antigravity-20261223` (or `pixa-v0.7.1-build1` / `c5353fd4f9624dd0d919c71a7d6c3911c0582a90`).
