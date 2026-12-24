# Pixa Mac Build 4

Branch: `pixa-mac-intelligent-build4`. Verified baseline: `7bdfbcae16ba7664de1d5a02e53009b83f073bd2`, tagged `pixa-v0.7.1-build3`. Build 3 [verification](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51391957151) succeeded. The original working tree was clean.

The discovery rules are isolated from network, persistence and platform UI. Native Mac presentation consumes them through the existing staged shell. Shared collection caching retains backdrop and rating fields from the existing TMDB response. No schema migration is required.

Next checkpoint: wire the daily picks, thematic rotation, category destinations and personalised Discover tabs into the Mac shell.

## Implementation checkpoint

- Added the mixed daily picks, activity-derived titles, separate personalised media tabs, rotating thematic rows, and representative genre and decade artwork.
- Added combinable expanded catalogue filters, provider-specific genre destinations, official TMDB franchise catalogues, verified recently aired episode navigation, and delayed Mac quick actions. Existing playback, reconciliation, cloud schema and native identity remain in place.
- Automated fixtures exercised ten picks, discovery tab navigation, smart-filter composition, franchise navigation, existing Search, provider-region filtering, Library and reconciliation. Unit fixtures exercised daily and weekly rotation and artwork selection.

## Scope still requiring verification or implementation

- Editorial spotlights use the existing seasonal metadata. Verified award nominees/winners, verified extended universe orders, and curated thematic episode taxonomies are unavailable in the current metadata pipeline.
- Discovery does not yet support all requested smart-filter dimensions, a configurable trailer preview, recommendation exposure history across days, or a persistently materialised daily picks cache. Existing catalogue responses are cached and daily selection is deterministic for the same inputs.
- The latest changes require the full Mac-only Actions run, fixture review and native package checksum verification. Physical-device testing remains pending.
