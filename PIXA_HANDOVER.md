# PIXA_HANDOVER.md

Last updated: `2026-12-23` (Antigravity session, Phase 0–3 completed; Phase 5 awaiting original Build 2 requirements)

## Current State Summary

| Field | Value |
| --- | --- |
| Repository | `piyushsolanki3000-debug/stremio-web` (GitHub visibility: **public**) |
| Active branch | `antigravity/v0.7.1-build2` (created locally from `c5353fd4f9624dd0d919c71a7d6c3911c0582a90`) |
| Pre-Antigravity checkpoint tag | `pixa-pre-antigravity-20261223` (local annotated tag; not yet pushed) |
| Original Codex branch | `origin/pixa-native-v0.7.1` |
| Original Codex commit SHA | `c5353fd4f9624dd0d919c71a7d6c3911c0582a90` |
| Last confirmed Codex native version | `0.7.1` Build `1` (*Personalised Discovery Edition*, tag `pixa-v0.7.1-build1`) |
| Last confirmed Codex web preview version | `0.6.0` Build `1` (branch `origin/pixa-web-preview`, SHA `0bcfd964c3ec2de8c5b5a1adc2dcf1878b74340e`) |
| Target release | Pixa `v0.7.1` Build `2` (**not started in Git history — requirements missing**) |
| Uncommitted changes at handover | None (clean clone of `origin/pixa-native-v0.7.1`; local MacBook Air M1 working tree is not mounted in this remote Linux VM) |
| Push status | Tag and branch exist locally in `/home/antigravity/piyushsolanki3000-debug/stremio-web`. Awaiting user confirmation before pushing to the **public** repo `piyushsolanki3000-debug/stremio-web`. |

## Platform Baseline Table

| Platform | Pinned Source SHA (in `release.json`) | Golden Reference Tag / SHA | Bundle ID | Min OS | Artwork Disk Cap | Latest CI Package (v0.7.1 Build 1) |
| --- | --- | --- | --- | --- | --- | --- |
| iPad (ARM64, iPad mini 2) | `1bd91a13349c81c5ab6137eac2345e5e747b1be5` (`pixa-native-ipad-build8-baseline`) | `pi-ipad-v0.6.0-build7-golden` (`9c0df60c4b5718adb664057f7c5889af0582e84a`) | `com.stremiolite.pi` | iOS `12.0` | `150 MiB` | Run `51288148801` / Artifact `17643960613` (`Pixa-v0.7.1-Build1-ipad-ARM64`) |
| iPhone (ARM64, iPhone 16) | `3b8728675f7cdac594f021449e6146b66f8c9476` (`pixa-native-iphone-build5-baseline`) | `pi-iphone-v0.6.0-build4-golden` (`094f60a9be5e13682c7e868b363f71797f1f8db5`) | `com.stremiolite.pi.iphone` | iOS `16.0` | `300 MiB` | Run `51288148801` / Artifact `17642927459` (`Pixa-v0.7.1-Build1-iphone-ARM64`) |
| macOS (ARM64, M1) | `f574b8df879f6df22c68603401af13566c445c96` (`native-macos-pi`) | `pi-macos-v0.6.0-build1-rollback` (`f574b8df879f6df22c68603401af13566c445c96`) | `com.stremiolite.pi.macos` | macOS `13.0` | `500 MiB` | Run `51288148801` / Artifact `17642698306` (`Pixa-v0.7.1-Build1-mac-ARM64`) |
| Web (static PWA) | `0bcfd964c3ec2de8c5b5a1adc2dcf1878b74340e` (`origin/pixa-web-preview`) | — | Static web origin | Modern browser (iOS 12 Safari unverified) | Browser storage | Run `51273667973` / Artifact `17637032830` (`pixa-web-v0.6.0-build1`) |

Note: Root `package.json` reports `"version": "6.1.3"` because it is inherited from upstream `Stremio/stremio-web`. Pixa's authoritative native version is in `native-release/release.json` and `native-release/finish.py`.

## Prior Stable / Release References

- `pixa-v0.7.1-build1` → `c5353fd4f9624dd0d919c71a7d6c3911c0582a90` (CI success, physical acceptance pending)
- `pixa-v0.7.0-build1` → `884c50ff115804965dc2bdc3ba1ae96ea075e35e` (CI run `51283305084`, artifacts `17641194689` iPad, `17639949579` iPhone, `17641287434` Mac; physical acceptance pending)
- `pre-independence-stable-ipad-v0.5.2-build59` → `139793ce066c9c920962e3cf5859bf967771bae3`
- `pixa-preweb-stremio-lite-stable` → `c4c8bde5332289676ee9d9114259fc4969057d1f`

## Execution Environment Limitations

- Antigravity runs on a **remote Linux x86_64 VM** (Ubuntu 24.04, 4 CPUs, 15 GiB RAM, `git 2.56.1`, `node v22.23.5`, `pnpm 12.21.0`, `python3 3.12.16`, `gh 2.103.3`, `clang 18.1.3`, `docker 29.10.0`).
- The user's **MacBook Air M1 (ARM64, 8 GB RAM)** local filesystem and **Xcode / macOS / iOS SDKs** are **not** accessible from this remote VM.
- Native IPA/DMG compilation is performed via GitHub Actions workflow [`.github/workflows/pixa-native.yml`](.github/workflows/pixa-native.yml) on `macos-26-intel` runners (which successfully built ARM64 iPad, iPhone, and macOS artifacts for `v0.7.1 Build 1`).
- Supabase plugin is not connected; existing source uses `pi/cloud.js` + `pi/supabase.sql` (`pi_records` + `pi_push`).

## Verification & Test Results

- `node native-release/sync-test.cjs` → **PASS** (burst coalescing, foreground priority, background checkpoint, in-flight deduplication)
- `node native-release/discovery-test.cjs` → **PASS** (language eligibility, explicit seed exclusion, reset boundary, provider/network separation, per-field merge)
- GitHub Actions `Pixa Unified Native Edition` run `51288148801` on `c5353fd4f9624dd0d919c71a7d6c3911c0582a90` → **ALL 6 JOBS SUCCEEDED** (synthetic fixtures + ARM64 packaging for iPad, iPhone, macOS)
- Physical-device testing: **NOT performed** in this session.

## Completed Requirements

- Phase 0: Remote environment & toolchain verification complete.
- Phase 1: Repository inspection and local pre-Antigravity annotated tag (`pixa-pre-antigravity-20261223`) + branch (`antigravity/v0.7.1-build2`) created.
- Phase 2: Exact versions, build numbers, bundle IDs, commit SHAs, tags, and CI artifacts verified.
- Phase 3: Handover & architecture documentation created (`AGENTS.md`, `PIXA_HANDOVER.md`, `PIXA_ARCHITECTURE.md`, `PLATFORM_FEATURE_MATRIX.md`, `BUILD_GUIDE.md`, `CHANGELOG.md`).

## Pending Requirements / Blockers

1. **BLOCKED — Original v0.7.1 Build 2 requirements missing**: The prompt ended with `[Paste the original v0.7.1 Build 2 prompt here.]`. No `v0.7.1 Build 2` partial commits were found in GitHub history.
2. **Awaiting confirmation — Push to public repo**: Confirm whether `pixa-pre-antigravity-20261223` and `antigravity/v0.7.1-build2` should be pushed to public repo `piyushsolanki3000-debug/stremio-web` (or if a separate private repository exists that has not been granted access).
3. **Awaiting confirmation — Uncommitted local Mac work**: Because the remote VM cannot access the local MacBook Air M1, confirm whether Codex left any uncommitted local files or cloud-only work not pushed to `origin/pixa-native-v0.7.1`.
4. **Physical-device acceptance**: Still pending for both v0.7.0 Build 1 and v0.7.1 Build 1 (see `native-release/README.md`).

## Known Issues & Risks

- **Mixed-version settings sync**: A `v0.7.0` device can read/sync personal records from `v0.7.1`, but writing settings from `v0.7.0` may strip newer preference extensions. Limit mixed-version edits and keep a backup.
- **Public repo visibility**: `stremio-web` is public; never commit Supabase URLs, keys, credentials, or personal backups.
- **iOS suspension / force-quit**: Final cloud upload cannot be guaranteed after OS suspension or force termination.
- **Ad-hoc signing**: macOS DMG is ad-hoc signed (not notarized); iOS IPAs require Sideloadly signing with the existing identity & bundle ID override for in-place upgrades.

## Exact Next Task

1. Obtain the original **Pixa v0.7.1 Build 2** requirements from the user.
2. Audit each requirement against `c5353fd4f9624dd0d919c71a7d6c3911c0582a90` (and `0bcfd964c3ec2de8c5b5a1adc2dcf1878b74340e` if web is in scope), classifying each as Completed/Unverified/Partial/Not implemented/Blocked.
3. Confirm whether to push checkpoint tag and branch to GitHub, then implement Build 2 incrementally on `antigravity/v0.7.1-build2`.

## Recovery Paths

- **Path A (Continue from Antigravity state)**: Check out branch `antigravity/v0.7.1-build2` (latest validated commit).
- **Path B (Recover exact pre-Antigravity Codex state)**: Check out tag `pixa-pre-antigravity-20261223` (or `pixa-v0.7.1-build1` / commit `c5353fd4f9624dd0d919c71a7d6c3911c0582a90`).
