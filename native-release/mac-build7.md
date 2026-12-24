# Pixa macOS Build 7 · Dynamic Personalisation & Experience

Baseline: user-accepted Build 6, commit `4fefcb37725f6477335878b3fb2b9ad92736df81`, rollback tag `pixa-v0.7.1-build6-rollback`.
[Verified Build 6 DMG](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51502671352/artifacts/17734746439).
SHA-256 `da6bb452d6260d24a7fc17e35a6a7206693e710ec6dfff0e10976458973d1c42`.

Build 7 uses Mac-only overlays. Existing sync schemas and playback code are outside the implementation scope.

## Change inventory

- Mac taste indexing reads the personal library, including imported history and completion records. Per-title aggregation, language eligibility, time-decayed recency, explicit likes and save/progress signals inform ranking and rotating explainable seeds. TMDB metadata is enriched in bounded background batches.
- All mode combines equivalent Home rows. Genre, decade and provider routes keep their catalogue constraints and show portrait shelves. Collections combines the four curated groups with official TMDB collections and distinguishes verified membership from similarity results.
- Smart Filters is the only redesigned catalogue with a vertical results grid. It uses approximately 30-item batches and keeps advanced controls out of ordinary hubs. Release Calendar uses portrait shelves and distinguishes unconfirmed dates.
- Search uses independent Movies, TV Shows and People lanes, with cancellation, finite timeouts, caching and per-lane retries. The previous typed-search path used one active transport and depended on the selected category.
- Existing application identity, data paths and playback are unchanged.

## Metadata boundaries

- TMDB discovery accepts numeric catalogue IDs for several advanced facets. The UI uses those explicitly. Crew filtering matches TMDB crew membership rather than an independently verified directing credit.
- Global runtime sorting, local recently watched/added sorting across remote results, TV season-count filtering and complete episode certification are not implemented. The API does not provide accurate whole-catalogue combinations for these controls through the current discovery paths.
- Franchise membership is based on official TMDB movie collections. Related results are recommendations. Availability is limited to the provider metadata and selected region.
- The artwork and release checks use fixtures. Live service acceptance and an Apple Silicon GUI launch remain physical-device checks.
