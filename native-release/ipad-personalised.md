# iPad v0.7.1 Build 2

Baseline: iPad v0.7.0 Build 1, release source `884c50ff115804965dc2bdc3ba1ae96ea075e35e`, pinned native source `1bd91a13349c81c5ab6137eac2345e5e747b1be5`, rollback tag `pixa-ipad-v0.7.0-build1-rollback`. [Baseline IPA](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51283305084/artifacts/17641194689).
Parity reference: Mac Build 7, `ffcb9cb5359f5d0d80fa109ef90052a3cff025eb`. [Verified Mac build](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51528542496). iPad v0.7.1 Build 1 was already packaged, so the next iPad artifact uses Build 2.

| Workstream | Implementation target |
| --- | --- |
| Unified Home, historical taste, category hubs and Collections | Reuse verified Mac discovery runtime in the generated iPad shell |
| P01 | Store a daily local publication snapshot. Keep playback and history refresh separate |
| P02–P04 | Carry contextual genre IDs and curated groups forward. Handle empty destinations |
| P05 | Isolate Library search to the current subsection |
| Smart Filters, Search and Calendar | Reuse grouped shelves and bounded progression with legacy-compatible controls |
| Playback, sync, upgrade and packaging | Keep existing native iOS 12 tools, identifiers and data layout |

## Changes and validation boundaries

- The iPad shell receives Unified Home, grouped Search, movie and TV catalogue hubs, official franchise and curated collections, dedicated Smart Filters, and the artwork release calendar. The bottom navigation is icon based and the iPad layout uses explicit legacy WebKit dimensions.
- Daily snapshots are local to this installation. They preserve published picks, recommendation ordering and seed selection while the personal data records and watching state continue to update. Recommendations with no eligible metadata can be populated later. No personal data migration or cloud schema change is needed.
- Movie Adventure and TV Action & Adventure use TMDB genre IDs 12 and 10759 respectively. The iPad fixture verifies both requests and result navigation. Browser fixtures do not verify every live provider or its availability in every region.
- Smart Filters can combine TMDB-supported criteria and local watch, like and library status. Whole-catalogue runtime or personal-activity sorting, TV season count and episode certification are unavailable. Large grids use incremental batches. Sustained 1 GB memory behaviour still requires a device run.
- Use the same Apple ID, bundle ID, and Sideloadly signing configuration as the existing installation. Back up personal records and keep the Build 1 IPA. Install over the current app without deleting it. If iOS rejects the upgrade, retain the current installation and verify the signing identity before retrying.
- Physical acceptance includes iOS 12.5.8 launch and in-place upgrade, portrait and landscape rendering, local and cloud data, navigation stress, MP4/MKV and subtitle playback, downloads, resume, and the historical 9.5–11% per-hour 1080p battery target. No device battery measurement is available from CI.
