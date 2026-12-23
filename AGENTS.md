# AGENTS.md — Pixa AI Coding Agent Guide

> Entry point for Codex, Antigravity, Claude Code, or any other AI coding agent resuming **Pixa** without access to prior conversation history.

## Identity & Scope

- **Application**: Pixa — *Your Personal Media Hub* (formerly Stremio Lite / Stremio Lite Project Independence)
- **Repository**: `piyushsolanki3000-debug/stremio-web` (currently **public** on GitHub; verify before pushing sensitive or private notes)
- **Approved branding**: `native-release/brand/Pixa-App-Icon.png` (purple/magenta-to-blue cinematic clapperboard, striped raised clapstick, white play triangle, dark navy rounded-square background). Do **not** regenerate or redesign the icon.
- **Unrelated repo note**: `piyushsolanki3000-debug/stremios` is an older fork of `siiddhantt/stremios` (last pushed 2026-12-11, `v0.8.3-beta.1`) — do not confuse it with Pixa.

## Mandatory Recovery & Branch Policy

- **Pre-Antigravity checkpoint tag**: `pixa-pre-antigravity-20261223` → `c5353fd4f9624dd0d919c71a7d6c3911c0582a90` (matches `pixa-v0.7.1-build1` / `origin/pixa-native-v0.7.1`). Never move or overwrite this tag.
- **Active development branch**: `antigravity/v0.7.1-build2` (branched from `pixa-pre-antigravity-20261223`).
- **Protected / baseline branches & tags** — do not modify or force-push:
  - `origin/pixa-native-v0.7.1` (`c5353fd4f9624dd0d919c71a7d6c3911c0582a90`, tag `pixa-v0.7.1-build1`)
  - `origin/pixa-native-v0.7.0` (`884c50ff115804965dc2bdc3ba1ae96ea075e35e`, tag `pixa-v0.7.0-build1`)
  - `origin/pixa-web-preview` (`0bcfd964c3ec2de8c5b5a1adc2dcf1878b74340e`)
  - `origin/native-ios12-pi` (`9c0df60c4b5718adb664057f7c5889af0582e84a`, tag `pi-ipad-v0.6.0-build7-golden`)
  - `origin/native-ios-pi-iphone` (`3b8728675f7cdac594f021449e6146b66f8c9476`, tag `pixa-native-iphone-build5-baseline`; golden `pi-iphone-v0.6.0-build4-golden` → `094f60a9be5e13682c7e868b363f71797f1f8db5`)
  - `origin/native-macos-pi` (`f574b8df879f6df22c68603401af13566c445c96`, tag `pi-macos-v0.6.0-build1-rollback`)
  - `origin/development` (`4181c3b28d3c36933369e1dd846fc2e123a6b936` — upstream Stremio Web base)
  - `origin/gh-pages` (`69dd9d6ad641ccce2439db5ea8768eaa835e66bc`)

## Change Classification Policy

- **Category A (Shared functionality)**: Library, Continue Watching, watch history, playback progress, watched/liked status, recommendations, collections/playlists, cloud sync, metadata, backup/restore, import/export, discovery policy. Implement in shared `pi/` files or checked release overlays in `native-release/` so iPad, iPhone, and macOS stay consistent. Consider Web (`pixa-web-preview`) separately.
- **Category B (Platform-specific)**: Layout, navigation, button placement, player controls, device-specific playback caps, battery efficiency, OS compatibility. Keep changes scoped to the affected platform adapter (`pi/`, `pi-phone/`, `pi-macos/`, `macos/`, `native/`).

## Hard Guardrails

1. Preserve existing bundle IDs, executable names, minimum OS versions, SQLite schema, Keychain identities, and download paths.
2. Never commit secrets, API keys, service-role tokens, or user personal backups.
3. Never disable Supabase Row Level Security (RLS), run destructive migrations, or require Supabase plugin installation.
4. Preserve legacy **iOS 12.0+** compatibility for iPad mini 2 (ARM64, no unnecessary 4K/HDR processing, H.264 720p/1080p hardware decode).
5. Preserve MP4/MKV/HLS playback, AVPlayer + MobileVLCKit/VLCKit fallbacks, audio/subtitle selection, subtitle delay, resume, episode navigation, and battery efficiency.
6. Always run shared tests after edits: `node native-release/sync-test.cjs && node native-release/discovery-test.cjs`.
7. Distinguish clearly between unit tests, Playwright/WebKit synthetic fixtures, CI compilation, and **physical-device testing**. Never claim physical-device testing unless actually performed.
8. Do not label a release "stable" or merge into protected branches without explicit user approval.

## Key Documents

- [PIXA_HANDOVER.md](PIXA_HANDOVER.md) — Current status, versions, commit SHAs, CI artifacts, blockers, exact next step.
- [PIXA_ARCHITECTURE.md](PIXA_ARCHITECTURE.md) — Overlay build architecture, Supabase sync contract, storage & playback layers.
- [PLATFORM_FEATURE_MATRIX.md](PLATFORM_FEATURE_MATRIX.md) — Cross-platform feature parity and limitations.
- [BUILD_GUIDE.md](BUILD_GUIDE.md) — Local tests, CI workflows, staging, packaging, and upgrade safety.
- [CHANGELOG.md](CHANGELOG.md) — Version and build history through Pixa v0.7.1 Build 1.
- [native-release/README.md](native-release/README.md) — Upstream Codex release notes and acceptance checklists.
