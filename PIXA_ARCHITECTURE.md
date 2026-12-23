# PIXA_ARCHITECTURE.md

## High-Level Design

Pixa is built as a **unified release overlay** on top of pinned, proven per-platform Project Independence (PI) source commits, rather than merging divergent platform UI branches together.

```text
Upstream Stremio Web (development, v6.1.3)
  └── Legacy Lite Web Shell (lite/index.html)
        ├── Native iOS 12 Base (native/)         ──► AVPlayer + MobileVLCKit 3.7.4
        ├── Project Independence Layer (pi/)     ──► SQLite, Keychain, Supabase sync, discovery
        │     ├── iPad pinned baseline           (1bd91a133, iOS 12.0+, com.stremiolite.pi)
        │     ├── iPhone pinned baseline         (3b8728675, iOS 16.0+, com.stremiolite.pi.iphone)
        │     └── macOS pinned baseline          (f574b8df8, macOS 13.0+, com.stremiolite.pi.macos)
        └── Unified Release Overlay (native-release/)
              ├── release.json                   ──► Pinned SHAs, versions, bundle IDs, cache caps
              ├── stage.py                       ──► Detached worktree staging + shared JS/Obj-C overlays
              ├── finish.py                      ──► Info.plist branding, version, regional & policy patches
              └── brand/Pixa-App-Icon.png        ──► Approved master app icon
```

A separate branch, `origin/pixa-web-preview` (`0bcfd964c`), hosts the isolated static **Pixa Web** PWA edition (`pixa/build.py`), built from the PI desktop shell + original browser player with `localStorage` replaced by `pixaStorage` and relative-path service worker support.

## Core Modules (`pixa-native-v0.7.1`)

| Path | Responsibility |
| --- | --- |
| `native-release/release.json` | Release manifest: app name (`Pixa`), tagline (`Your Personal Media Hub`), version (`0.7.1`), build (`2`), edition (`Interface Refinement Edition`), per-platform source SHAs, golden tags, bundle IDs, minimum OS, disk cache caps. |
| `native-release/stage.py` | Creates a detached `git worktree` at each platform's pinned source SHA, copies approved icon and shared `pi/*.js` modules (including `search-core.js`), stages macOS-only `mac-ui.css`/`mac-ui.js`, updates `PIArtwork.m` cache caps, patches pause/checkpoint progress reporting, fixes `SLPlaybackChrome.m` panel/slider overlap on macOS, and injects dynamic build numbers into build scripts. |
| `native-release/finish.py` | Writes `CFBundleName`, `CFBundleDisplayName`, `CFBundleShortVersionString`, `CFBundleVersion` (asserting bundle ID & min OS invariants); rewrites legacy hard-coded `IN` discovery queries to `pixaRegion()`; applies language eligibility filter; injects `mac-ui.css` + `mac-ui.js` only when `platform == "mac"`; uses dynamic version/edition/build labels. |
| `pi/search-core.js` | Category A ES5-compatible shared search logic: query normalization, bounded LRU/TTL cache, stale-response & duplicate in-flight controller, Movie/TV/Person classification, metadata formatting, relevance ranking/deduplication, and 2D keyboard grid math. |
| `native-release/mac-ui.css` / `mac-ui.js` | Category B macOS-only interface & Search workspace refinements (Pixa dark palette, translucent header, hover/focus polish, badges, loading/empty/Retry states, `Cmd+K`/`/`/Arrow/`Escape` navigation). |
| `pi/cloud.js` | Supabase REST client, coalesced sync scheduler (`12000ms` default non-resetting timer, `immediate===true` foreground/checkpoint trigger, `30000ms`→`300000ms` exponential backoff), revision cursor reads (`pi_records`), batched RPC uploads (`pi_push`). |
| `pi/supabase.sql` | Existing database schema & RLS contract: `public.pi_records` (PK `(owner, profile, record_id)`, identity `revision`, `payload jsonb <= 262144` bytes, `updated_at`), RLS `pi_read_own` (`owner = auth.uid()`), `public.pi_push(p_profile, p_rows)` advisory-locked CAS upsert returning conflicts. |
| `pi/discovery-core.js` | Shared catalogue/discovery policy, original-language eligibility, explicit seed exclusions, reset boundaries, provider/network separation, per-field timestamped merge logic. |
| `pi/discovery-ui.js` | Shared UI for provider/network browsing, regional controls, calendar browsing, loaded-title filtering, and recommendation undo controls. |
| `pi/independence.js` | Core PI personal data, Library, history, Continue Watching, recommendations, and backup/restore logic. |
| `pi/collections.js` & `pi/presentation.js` | Collections/playlists and shared presentation helpers. |
| `pi/PIStore.m` / `PIStore.h` | Native SQLite persistence (including pending cloud upload table) and Keychain credential storage. |
| `pi/PIArtwork.m` / `PIArtwork.h` | Validated artwork `NSURLCache` pipeline (`150 MiB` iPad / `300 MiB` iPhone / `500 MiB` macOS disk caps, small memory cap) with hit/miss/timing diagnostics. |
| `pi/PISubtitles.m` / `subtitles.js` | Native subtitle handling and OpenSubtitles integration. |
| `pi-macos/` | AppKit/WKWebView bridge, desktop CSS/JS shell, encrypted device configuration transfer (`PITransfer.m`, `transfer.js`), and ARM64 DMG packaging (`build.sh`). |

## Data & Synchronization Contract

- **No new database or RPC migration** is used for `v0.7.1`. New discovery preferences are stored as timestamped entries inside the existing `settings` payload; missing entries are not treated as deletions.
- **Conflict handling**: Optimistic concurrency via `revision` inside `public.pi_push`, serialized per user via `pg_advisory_xact_lock`. Mismatched revisions return `{ conflict: true, revision, payload }` for client-side merge.
- **Playback progress persistence**:
  - Pause/close/background triggers `checkpoint` (`rec.pixaPriorityCheckpoint = true`) and immediate `syncProgress(true)`.
  - Periodic native progress upload throttling reduced from 30s to 5s minimum interval (`native-release/stage.py`).
  - `visibilitychange` (when hidden) and `pagehide` fire best-effort priority checkpoints.
  - Note: OS suspension or force termination can still drop final uploads.
- **Quota / traffic awareness**: One continuously playing device at a 12s coalesce interval generates ~300 sync passes/hour (up to ~900 HTTP requests if auth refresh + cursor read + push occur every pass).

## Playback Architecture

- **iPad (`iOS 12.0+`, ARM64)**: `AVPlayer` primary for MP4/HLS, `MobileVLCKit 3.7.4` for MKV and fallback. Hardware decoding preferred; smart compatibility screens out identified unsupported codecs and >1080p streams. Foreground `NSURLSession` downloads under Application Support.
- **iPhone (`iOS 16.0+`, ARM64)**: Same dual `AVPlayer` + `MobileVLCKit 3.7.4` architecture with phone layout/geometry.
- **macOS (`macOS 13.0+`, ARM64)**: AppKit + WKWebView with `AVPlayer` and bundled `VLCKit`, desktop controls, captions anchored to video viewport, ad-hoc signed DMG.
- **Web (`pixa-web-preview`)**: Browser-native `<video>` decoder only; no browser remuxer. Direct HTTPS + CORS required for providers and OpenSubtitles.

## Discovery & Regional Policy (`v0.7.1`)

- Default region: **`US`** (previously hard-coded `IN`).
- Provider availability uses region-specific TMDB/JustWatch metadata (`watch_region`). Original network catalogue queries are kept separate.
- Recommendation candidates and learning seeds pass through original-language eligibility. User-owned records (Library, history, Continue Watching) and manual search remain unrestricted.
- Legacy records with missing `original_language` are excluded from recommendations until classified via bounded metadata lookup or detail visit.
- Calendar browses a bounded set of saved titles on demand and reports known dates without inferring provider addition dates.

## Branding Palette (Approved Web & Shared Reference)

From `pixa/README.md` (`origin/pixa-web-preview`):
- Navy `#0B0B14`, Secondary `#11111D`, Surface `#171726`
- Violet `#743CF5`, Blue `#315CF5`, Cyan `#09BDF5`, Magenta `#D63AF2`
- Foreground `#F5F4FA`, Secondary text `#AAA7BC`
