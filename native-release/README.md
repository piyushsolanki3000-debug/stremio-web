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
