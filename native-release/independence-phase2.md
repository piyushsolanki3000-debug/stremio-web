# Pixa 0.7.2 Independence Phase 2

## Accepted rollback builds

| Platform | Revision | Rollback tag | CI artifact |
| --- | --- | --- | --- |
| iPad 0.7.1 Build 11 | `fc273e5dc308261941b0c8d4a782ce871f6cd2b8` | `pixa-ipad-v0.7.1-build11-candidate` | [ARM64 IPA](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/52100638529/artifacts/17971874165) |
| Mac 0.7.1 Build 8 | `4abdb20d985b27f11116cfa03650d1be3a0613f2` | `pixa-mac-v0.7.1-build8-candidate` | [Apple Silicon DMG](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/52103256368/artifacts/17974011269) |
| iPhone 0.7.1 Build 3 | `d3dd5c08097a620017852a401b1ee455b2b4b775` | `pixa-iphone-v0.7.1-build3-candidate` | [ARM64 IPA](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/52134322446/artifacts/17985797169) |

The shared branch descends from all three checked revisions. `pixa-independence-phase2-baseline` points to the accepted iPhone layout source, whose ancestry includes the Mac and iPad baselines. The independent web preview has a separate local branch, `pixa-independence-v0.7.2-web`, from `0bcfd964`. The web deployment was left in place.

## Candidate changes

- An on-by-default English audio preference applies at playback startup. AVPlayer uses the audible media selection group. VLC receives its language preference through the media options. Supported browser engines use the media element’s audio tracks. An unavailable English track leaves the selected/default track in place. Existing audio controls continue to allow manual selection.
- Provider destinations use the configured region and the provider IDs returned by TMDB. Discover requests specify flat-rate offers. A bounded second check verifies that the same provider ID occurs specifically in that title’s regional `flatrate` offers. This rejects a rental from the chosen provider when another provider has the subscription offer. Apple TV+ subscription ID 350 is distinct from Apple TV store ID 2. Prime Video regional entries are matched by their actual returned ID rather than by the Amazon name. TMDB/JustWatch catalogue metadata can lag actual availability, including offer changes and account tiers.
- Episode, season and bulk watched actions update lifetime decisions through the same local repository as title actions. They leave the session journal alone. A completed active episode can advance to an eligible released successor. Existing Download controls are still available.
- Packaged native shells remove the legacy Trakt automation script and native account bridge endpoints. Authenticated migration forms were replaced by the existing offline JSON import route. Legacy fallback code and residual source references still require audit, particularly in the standalone Lite source and optional metadata/artwork adapters. No production account or SQL changes were applied.
- Shared sanitization preserves qualifying legacy history and explicit episode statuses beyond the former 1,000 and 1,500 caps. The existing journal holds individually indexed viewing events and tombstones. Legacy title rows still have the 256 KiB compatibility ceiling. A larger legacy row requires a reversible move to individual records. The new journal indexes are additive and keep the same SQLite user version.

## iPad playback stutter

The Build 11-derived path schedules native progress writes at approximately five-second intervals during active playback. Each checkpoint previously fetched all saved titles over the WebKit bridge, then the write adapter fetched the entire set again to preserve existing metadata. The indexed title lookup reduces both requests to the active title. SQLite writes, the durable pending queue, and the existing pause, seek, and close checkpoints remain in use. Catalogue offer lookups start at most three requests concurrently and pause dispatch while native playback is isolated. A cloud merge still compares the expected local state, but writes only incoming title rows that actually changed.

This is a source-level finding, not a measurement of frame pacing on the A7. Existing Playback Diagnostics can distinguish buffering from dropped frames and identifies AVPlayer or VLC. Decoder choice, resolution, subtitles, audio sync settings and playback controls were retained. Compare Build 11 and the candidate on the same source, codec, resolution, network, brightness and subtitle settings. Repeat with a downloaded copy. Record engine, buffering events, ongoing buffering seconds, dropped frames, and whether stutter coincides with periodic progress saves, credit overlays or track changes. The historical power-consumption target requires a controlled device run.

## Data recovery and remaining release gates

Keep signed rollback installers and export the existing personal-data file before installing. The currently available schema 1 export is a library and preference backup. It does not include the independent session journal. Treat it as a partial backup until a journal-inclusive round trip is verified. Configuration transfer remains separate. Reuse the same signing identity and bundle ID for upgrades. On iOS, install in place with the existing Sideloadly settings.

The remaining work is to migrate oversized legacy data into indexed records with mixed-version compatibility, finish the legacy service audit, and implement streaming, versioned journal export/restore and user-approved automatic backup retention. Keep changes additive. Preserve original dates and unresolved imported records. Plan the new import as validate, preview, save pre-restore snapshot, then atomically apply. Repeated delivery must be idempotent. No production migration should be applied before isolated fixtures and rollback are verified.

## Physical acceptance

1. Upgrade a populated iPad Build 11 installation in place and check library, history, likes, downloads and account settings. Compare cold and cached startup, artwork scrolling and cast navigation.
2. Play known dual-audio AVPlayer MP4 and VLC MKV samples. Check English default, source default with no English, preference disabled, manual selection, subtitles, resume, credits and exit. Repeat the stutter comparison above.
3. Check Apple TV+ and Prime Video in the configured catalogue region against known included and rental-only titles. Confirm rental titles still appear in ordinary Search.
4. Mark an episode and a season watched and unwatched while offline. Confirm existing partial progress on unrelated episodes and Download still work. Reopen and sync between upgraded devices. Verify journal counts, dates and existing historical records.
5. Validate automatic backup generations, a large export and a complete journal restore on a separate profile once those features are implemented. Use a prepared backup to validate rollback. Verify Mac and iPhone accepted layouts, icons, downloads and playback independently.

## Queued for the next iPad, iPhone, and Mac releases

Clearing a title or episode from Watch History should also clear its corresponding Continue Watching entry and mark it unwatched. The details page, episode list, and player selector should show the unwatched state without a watched tick or completed progress bar. Apply the change locally immediately and sync the history deletion, explicit unwatched decision, and resume removal across devices. Scope the change to the selected title or episode, preserving Library membership, likes, downloads, and other episodes' state.

Before shipping, test the action offline and after restarting, then sync in both directions between devices. Verify that stale history and progress cannot restore the cleared state, and that a later intentional viewing can create fresh history and progress. Cover both individual episode and movie clears.

## Queued for the next releases — Playback check-in

Add an optional playback check-in for iPad, iPhone, and Mac. After 60 minutes of active playback, show “Still watching?” with a “Yes, keep watching” button and a visible 60-second countdown. A confirmation starts a fresh interval. With no confirmation, save the resume position, end playback, close the player, and release the sleep prevention held by playback so the operating system can apply the device’s normal idle sleep settings. Do not mark the title complete or advance to the next episode because the prompt expired.

Exclude pauses, buffering, and seeking from elapsed playback time. Test confirmation, timeout, manual close, app backgrounding, and autoplay transitions. Verify saved progress and normal idle sleep on each platform.

## Queued for the next releases — Embedded subtitle appearance

Support the same existing in-player subtitle edits for external and embedded text tracks wherever the selected format and renderer permit them. Cover every existing control, including size, background width, vertical alignment, and timing adjustments. Set a more readable default size for embedded text tracks when the user has no saved size preference. Apply changes during playback, keep external subtitle controls working, and retain track selection and timing.

Verify native AVPlayer and VLC paths on supported devices. Test plain text, styled ASS/SSA, and image-based tracks separately. Show which controls apply to the selected track, since bitmap subtitles cannot be restyled as text.

## Queued for the next releases — Decade genre and year filters

Inside a decade page, put compact Genre and Year dropdowns side by side on the right of the title row. Limit Year to the selected range, such as 2000 through 2009 for the 2000s. Default to All genres and All years. Let both filters work together, such as Comedy released in 2003. Apply the constraints to catalogue queries and pagination, preserve the active movie or TV selection, and retain the existing shelf layout. Verify the header stays usable at narrow phone widths and that switching decades resets the year selection.

## Queued for the next releases — VLC playback battery efficiency

Focus on battery drain during VLC video playback, particularly direct MKV playback on iPad mini 2. VLC already requests hardware-assisted decoding. Verify the actual decoder and profile avoidable timer, bridge, rendering, and background workload before changing playback settings. Preserve video quality, supported codecs, subtitles and subtitle sync, multi-audio, seeking, controls, playback progress, and offline downloads. Leave AVPlayer and idle browsing outside this work.

Compare the current build and candidate on a physical device using the same media, brightness, audio, and network conditions. Measure battery drain per hour, dropped frames, buffering, and thermal behavior. Include downloaded and streamed MKV samples where practical. Keep changes only if they preserve playback behavior and show a measurable benefit.

## Queued for the next releases — Prefer MP4 with VLC fallback

Add an optional playback setting on iPad, iPhone, and Mac that ranks compatible MP4 sources first for automatic playback and falls back to an eligible VLC source when no MP4 can play. Preserve existing quality and compatibility choices, embedded subtitle requirements, MKV support, manual source selection, and the separate strict Battery Saver mode. Test MP4 available, MP4 unavailable or failing, MKV support disabled, and manual selection.

For this optional Smart Auto mode, use the device-specific source order below. Advance when a tier has no compatible source or its candidates fail to play.

- iPad: MP4 1080p, MP4 720p, MKV 1080p, MKV 720p.
- Mac: MP4 4K, MP4 1080p, MKV 4K, MKV 1080p. Keep 720p available through manual source selection.
- iPhone proposed default: MP4 1080p, MP4 720p, MKV 1080p, MKV 720p. Leave 4K available for manual selection on compatible devices.

## Queued for the next iPad release — Restore visible Home at startup

On launch, show the first screen of the last valid Home snapshot before the full library read finishes. Use the cached media and artwork immediately when available. Keep the cached view visible while local progress and catalogue data refresh asynchronously. Update only changed media or progress in place, preserving category selection, shelf definitions and order, vertical loading beyond the first screen, horizontal scrolling and pagination, and scroll positions. Avoid showing a retrieving screen over usable cached content.

Verify populated and offline startup on iPad mini 2. Measure time to visible Home and confirm a refresh changes only the affected entries. Cover first launch without a snapshot and unchanged category and scrolling behavior.

Make cached startup reversible from iPad Settings. Default to showing cached Home first, with an option to restore the previous fresh-load behavior that clears Home and waits for it to load again. Persist the choice locally and apply it on the next launch. Switching modes must preserve personal data, category rules, and horizontal scrolling behavior.

## Playback and discovery candidate checkpoint

The native candidate is built from `a7e5d19f` on `pixa-next-release` ([Actions run](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/52477902480)). Build numbers are iPad 3, iPhone 2, and Mac 2 at version 0.7.2.

This checkpoint includes the optional format-and-resolution order for Smart Auto, default English track selection on iPad as well as Mac and iPhone, high-confidence external subtitle auto-selection with the best available result labeled, and combined genre and year filtering in decade hubs. It preserves the iPad rollback's playback checkpoint path and existing Battery Saver eligibility rules.

Still open for the full release are Watch History clearing across devices, the two-viewing retention rule, the playback check-in, embedded subtitle appearance controls, reversible iPad cached Home startup, and VLC battery profiling and physical validation. Portable journal backup/restore and oversized legacy record migration also remain open. Keep the previous installers available and leave production data and the web deployment untouched.
