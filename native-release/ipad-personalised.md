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
