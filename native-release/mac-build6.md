# Pixa v0.7.1 Build 6 · Unified Home Edition

## Baseline and rollback

Build 5 is `fc260a73a33c97d68a5905c24abf23502f3708db` on `pixa-mac-visual-build5`. Its [successful packaging and regression run](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51498979661) produced the accepted ARM64 candidate. The `pixa-v0.7.1-build5` tag preserves that commit. The original recovery checkpoint remains in the lineage.

## Discover inventory and Home migration

| Build 5 source | Build 6 destination |
| --- | --- |
| Highlights broad catalogue | Recently Released Movies, Recently Aired TV Shows, Popular Movies and TV Shows, Top Rated Movies and TV Shows, Trending Movies and TV Shows |
| Highlights specialised feeds | Trending trailers, upcoming movie releases, upcoming episodes, and weekly picks via their original loaders. Movie-only and TV-only feeds follow the global selector |
| Movies and TV Shows tabs | Canonical Your Next Watch shelves, activity-seeded recommendations, rotating genre and thematic selections, media-specific genres and decades, and recently aired episodes |
| Categories shortcuts | One Streaming Services shelf, separate movie and TV genre and decade browsers, existing franchise collections, and Smart Filters |
| Categories catalogue | Existing seasonal, personal, trending and curated collections, the complete thematic registry, and enabled television-network catalogues |
| Discover search shortcut | Removed in favour of the existing dedicated Search tab |

Overlapping recommendations use one source per media kind. Activity recommendations reuse one seed per title, and catalogue shelves deduplicate by media kind, canonical query constraints and recommendation semantics. Continue Watching retains its own progress data and landscape presentation. The session-only selector applies to Home and its destinations, including provider requests. A mismatched category returns to filtered Home.

Internal catalogue results use the ordinary poster components in horizontal rails with provider pagination. Filters layer new values on the category query, and Reset restores the initial query. Existing language and provider policies remain active.

## Verification

The Mac workflow runs the staged-shell WebKit regression suite, isolated PostgreSQL checks, playback-clock and battery-policy tests, native artwork and reconciliation checks, and ARM64 DMG packaging. Screenshots use mocked catalogue responses and are rendered from the staged Mac shell. Physical MacBook Air M1 validation and live provider behaviour remain acceptance checks. The package keeps the existing bundle identity, signing pipeline and data storage. No other platform is packaged.
