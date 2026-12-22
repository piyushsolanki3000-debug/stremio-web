# Stremio Lite PI v0.6.0 Build 5

This iPad release candidate is based on Build 4. It retains bundle ID `com.stremiolite.pi`, ARM64, and iOS 12.0 minimum. Back up PI and install it over Build 4 using the same Apple ID and effective bundle identifier in Sideloadly. Keep the app installed during renewal and upgrade so its local database and credentials remain available.

- [Build 4 rollback tag](https://github.com/piyushsolanki3000-debug/stremio-web/tree/pi-ipad-v0.6.0-build4-rollback)
- [Build 4 rollback IPA](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51005925698/artifacts/17523729268)

Stable Build 59 and the rollback tag `pre-independence-stable-ipad-v0.5.2-build59` remain unchanged.

## Changelog

- The poster resolver starts visible jobs immediately, prioritizes them ahead of prefetch, deduplicates native thumbnail requests, retains the existing bounded poster URL index, and uses a dedicated native disk cache with a 48 MiB limit for TMDB thumbnails. Cache misses recover through TMDB metadata and bounded size fallback. Existing non-PI artwork surfaces may continue to use their existing loading paths.
- Title actions retain the shared 46-point circular styling checked in Build 4. Library uses plus and tick SVGs, watched uses a separate tick, and preferences use neutral, liked, and disliked thumbs. Notifications are local-first, non-blocking, and clear after two seconds. Successful removal from Home Continue Watching uses the original context-menu action, preserves library membership, and queues the progress write through the existing store.
- PI catalogue cards and main grids use the Home poster reference of 126 × 189 CSS points. Standard filmography cards use image-only presentation with accessible names and missing-art fallback. The franchise Collection heading and row share an outer media section. Home Continue Watching and Extras keep their distinct landscape formats.
- Automatic subtitles default to on and can be disabled in Subtitles settings. The OpenSubtitles ranker checks known IDs, season and episode, language preference, hash, normalized release names, group, source, resolution, edition, and provider metadata. It selects and downloads one eligible result in the background if the track is still unset. A user selection supersedes a pending download. Existing add-on and embedded controls remain usable. When no external track is available, PI requests the existing embedded track list and selects a clearly labelled preferred-language track when the engine exposes one. Manual actions take priority.
- Collections retain the existing dropdown and permanent categories. Active fixed-date seasonal rules, weekly TMDB trending groups, and local genre-led personal collections appear above permanent ones. Weekly groups are emitted only with sufficient matching results. Definitions use stable IDs and selected collections paginate through the existing horizontal rail. The bounded page cache refreshes after approximately 24 hours and can serve prior results after a request failure.
- The working Supabase configuration, Keychain items, database schema, `public.pi_records`, profile name, `pi_push` contract, and pending-write acknowledgments are unchanged. No SQL rerun or project recreation is required for a working installation. The app continues to operate locally. Stremio and Trakt import, add-ons, AVPlayer, MobileVLCKit, trailer player, downloads and battery policy are inherited.

## Automated and visual acceptance

CI's generated-shell tests run in Chromium and a modern WebKit engine at iPad mini viewport dimensions. They exercise title-action dimensions and alignment, membership independence, preference cycling, artwork success and fallback, season-window selection, absence of catalogue menus, subtitle search and selection with mocked responses, and cloud upload, repeat sync and download with mocked endpoints. Separate PostgreSQL fixtures exercise account isolation and revisions. The native workflow verifies ARM64, iOS 12 deployment target, framework linkage, signature, and package integrity. These are fixture and packaging results.

The user previously verified live Build 4 Supabase writes on the target iPad. Build 5's tests do not repeat that live test. The WebKit images are fixture captures from a newer engine and do not establish iOS 12 rendering.

## Remaining limitations

The disk cache covers TMDB artwork routed through the new resolver. Actual iOS 12 disk-cache behavior and all inherited poster paths require checking. The seasonal engine currently rotates supported fixed-date windows. It does not publish movable-festival rules without a maintained date source. Personal collections are genre-led; detailed actor affinity and latest-episode verification beyond the existing TMDB air-date query are incomplete. UI and automations are iPad-only in this release.

## Physical iPad acceptance checklist

1. Back up Build 4. Install in place and confirm your existing database, cloud connection, add-ons and downloads are retained.
2. Open Library cold, switch tabs and relaunch while offline. Compare cached poster appearance with unresolved titles. Reconnect and verify missing artwork recovers. Check portrait and landscape margins, title-action icons, timed notifications, collection alignment and cast filmography.
3. Open the Home Continue Watching menu and verify removal retains the Library item and history. Check movie watched state and episode resume. Reconnect after an offline edit, sync, and verify the resulting cloud row without deleting or recreating your project.
4. Play representative compatible MP4 and MKV files. Confirm automatic subtitles, manual Off, delay and audio selection. Check episode transitions, intro and credits controls, trailers and Extras.
5. Download an authorized fixture and verify its actual offline playback. Check rotation, gestures, and battery diagnostics. No Build 5 device playback, offline download run, Sideloadly renewal or battery measurement was performed in CI.
