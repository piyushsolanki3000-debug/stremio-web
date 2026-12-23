# CHANGELOG.md

## Unreleased — `v0.7.1 Build 2` (branch `antigravity/v0.7.1-build2`)

- **Phase 0–3 Recovery & Documentation** (Antigravity, `2026-12-23`):
  - Verified remote Linux VM environment (no local Xcode/macOS SDK; GitHub Actions handles ARM64 packaging).
  - Created local annotated checkpoint tag `pixa-pre-antigravity-20261223` at `c5353fd4f9624dd0d919c71a7d6c3911c0582a90`.
  - Created branch `antigravity/v0.7.1-build2` from checkpoint.
  - Added `AGENTS.md`, `PIXA_HANDOVER.md`, `PIXA_ARCHITECTURE.md`, `PLATFORM_FEATURE_MATRIX.md`, `BUILD_GUIDE.md`, and `CHANGELOG.md`.
  - Verified shared unit tests pass (`sync-test.cjs`, `discovery-test.cjs`).
- **Pending**: Original `v0.7.1 Build 2` requirements were not yet included in the handover prompt; awaiting requirements before making functional code changes.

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
