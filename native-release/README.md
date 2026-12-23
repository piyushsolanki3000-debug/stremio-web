# Pixa Unified Native Edition

The release manifest pins reviewed source per platform. iPad uses the Build 7 lineage with its Build 8 migration utility to retain encrypted export compatibility. iPhone Build 4 remains the accepted golden reference and the packaged Build 5 supplies the newer UI. Mac uses the successful Build 1 packaging commit. Existing artifacts and branches remain in place.

| Capability | iPad Build 8 | iPhone Build 5 | Mac Build 1 |
| --- | --- | --- | --- |
| Personal records, preferences, TMDB, discovery, add-ons, subtitles | PI shell and SQLite bridge | PI shell and SQLite bridge | PI shell and AppKit bridge |
| Supabase account, queue, conflict handling | PI cloud client, pi_records and pi_push | Same | Same |
| Encrypted configuration | Export | Import and export | Import and export |
| Playback | AVPlayer and MobileVLCKit with iOS 12 caps | AVPlayer and MobileVLCKit with phone geometry | AVPlayer and VLCKit with AppKit controls |
| Home Continue Watching | Direct resume | Direct resume | Direct resume |
| Library Continue Watching | Build 7 behavior | Portrait title links | Portrait title links |
| Artwork | Validated NSURLCache at 48 MiB | Validated NSURLCache at 48 MiB | Validated NSURLCache at 250 MiB with diagnostics |

Category A changes belong in shared PI source or in a shared, checked release transformation when pinned lineages differ. Exercise the same contracts against all three platforms and consider web implications separately. Category B changes stay with their platform adapters and can be built separately. The original accepted interfaces, asset licences, storage keys and SQL contract are the baseline.

The previous build runs are 51075044117 (iPad Golden), 51081319045 (migration utility), 51226176728 (iPhone Golden), 51229280991 (iPhone 5), and 51234298898 (Mac). There are no physical launch, battery, sync latency or memory measurements for the new builds in this environment. Existing caching already validates image payloads and limits concurrency. The iPad’s small disk cache could evict posters sooner, but there is no hardware trace confirming the reason for every reload.

## Release and verification

The workflow stages each pinned source in a detached worktree before applying the release layers. The existing platform scripts do the linking, dependency verification and ad-hoc signing. Packages use the original bundle IDs, executable names, minimum OS versions and data paths. The branded Mac bundle has a new filename. Replace the old app in /Applications after confirming you have the previous DMG, to avoid launching the wrong copy. The Mac DMG is ad-hoc signed and has no notarisation. For iOS, use the same Sideloadly account and bundle ID override as before. Keep the old app installed while upgrading. Verify local data and Keychain access before relying on continuity. A lower version rollback may be rejected by the installer; keep a personal-data backup and retain the old signed package.

Cloud writes previously used a reset-on-change 12-second timer and skipped playback, with a native periodic progress attempt of up to 30 seconds. The new scheduler coalesces without resetting the deadline, refreshes on foreground, and accepts native pause/exit checkpoint requests. The existing SQLite pending table, acknowledgment tokens, CAS merge, server RPC and SQL remain the same. There is no production SQL step. One continuously playing device at a 12-second interval can create roughly 300 sync passes per hour, up to about 900 HTTP requests if each pass refreshes auth, reads revisions and uploads one batch. Intermittent viewing and unchanged playback generate fewer writes. Actual latency and usage require production observation. iOS suspension and forced termination can still prevent any final upload.

The existing iOS artwork cache directory remains in use. The three targets share validation and diagnostics and use 150, 300 and 500 MiB disk caps. In-memory poster limits stay small. Playback engines, native colours and hardware capability filters are carried forward. There is no new MKV remux path.

### Owner acceptance

- Verify the icon, header, About version and original native theme on each device.
- Upgrade without uninstalling. Check service login, library, downloads, add-ons, history and watched episode state.
- In an isolated account, pause, rewind, switch episodes, background, close and force terminate on one device. Check resume after foregrounding on a second device. Repeat offline and reconnect. Confirm removals remain removed and other fields survive concurrent edits.
- Check Mac Discover sizing, window resize and fullscreen; iPhone portrait and landscape geometry; and legacy iPad scrolling, artwork persistence, MP4, MKV and subtitles.
- Measure cold and warm launch, playback startup, memory, and per-hour battery consumption against the old package under the same conditions.

## v0.7.1 baseline

The completed v0.7.0 packages remain on Actions run 51283305084 (iPad artifact 17641194689, iPhone 17639949579, Mac 17641287434). Tag pixa-v0.7.0-build1 pins commit 884c50ff115804965dc2bdc3ba1ae96ea075e35e. Physical acceptance is still pending. The baseline audit found hard-coded India discovery queries, language filtering limited to candidates rather than seed records, and grids measured only when visible at the instant of a scheduled resize.

## Personalised Discovery Edition

The native-only release overlays shared discovery logic on the same pinned platform adapters. Provider availability uses region-specific TMDB/JustWatch metadata. Original network catalogue queries are separate. US is the explicit default. Recommendation candidates and learning seeds go through original-language eligibility, while user-owned records and manual search remain unrestricted. Legacy records with missing language are excluded until a bounded metadata lookup or detail visit classifies them. The calendar browses a bounded set of saved titles on demand and reports known dates. The selected provider catalogue includes a filter for already loaded titles. Provider addition dates and original-series availability are not inferred.

New synchronised fields are timestamped entries under the existing settings payload. Missing entries are not treated as deletions. The same revision/acknowledgement path is used without a database or RPC migration. The legacy settings envelope keeps its existing merge semantics. A v0.7.0 device can still read and sync the personal records; it may strip newer preference extensions when it writes settings, so limit mixed-version edits and keep a backup.

For either a direct v0.6.0 upgrade or a v0.7.0 upgrade, export a personal backup and an encrypted device configuration backup where available before installing. Do not uninstall to upgrade. Use the same Sideloadly signing identity and bundle ID. On Mac close the previous app, mount the ad-hoc-signed DMG, and replace the old bundle. Keep the previous installer and backup for rollback. No intentional change was made to download paths, SQLite migrations, Keychain identities or playback engines. The original privacy and build limitations apply.

### Acceptance additions

- Confirm default US catalogues on all three devices. Change region and allow an additional language from Settings. Confirm an English-language title from outside the US still ranks when eligible.
- Play and like a Hindi title. Check that it remains in history, Library and Continue Watching while it is excluded from English recommendations. Verify manual search and undo controls.
- Compare initial iPad landscape/portrait, rotate repeatedly and resize Mac. Browse Home, Categories, a provider and an original network, and exercise pagination. Check resume behavior from both Continue Watching surfaces.
- Verify selected providers, networks, Home order and exclusions across devices after simultaneous edits and an offline reconnect. Verify calendar dates against known titles and check playback files, captions and upgrade credentials.
- Physical-device timings, memory and battery, live provider availability, real cloud usage, and signed upgrade/rollback validation are outside the automated fixtures. No additional infrastructure is provisioned.
