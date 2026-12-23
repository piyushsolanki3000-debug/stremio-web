# Mac Final Polish Edition

Build 3 starts from physically reviewed Build 2, commit 6a64209e583aa0d3df08b25ca57c1fba4756d9fa. The pixa-v0.7.1-build2 tag and the original recovery tag are retained. No experimental branch was used.

Use Settings → Reconcile Episode History to select a series, preview the exact inferred episodes and apply. A verified TMDB-to-IMDb mapping, dated aired episodes and a usable resume record or dated episode-completion event are required. Specials, ambiguous metadata, explicit unwatched flags and accessible local history exclusions are skipped. Older records may lack provenance for an unwatched episode, so review the checkboxes before applying. Inferences never create viewing timestamps or completion events. Existing clients can read the updated episode bitmap.

The Mac writes a per-operation journal in its existing Application Support directory before the transactional local update. The apply operation checks that the record still matches the preview. Undo Last Reconciliation checks the result still matches the journal before restoring it. The existing durable queue uploads one changed series record through Supabase. There is no production migration. Avoid editing a series simultaneously from an older application that lacks the newer inference annotation.

For physical acceptance, verify live Search, the larger Home resume cards, scrolling beyond the first watched-history page, provider logo tiles, resize and native fullscreen, retained credentials and playback. Preview one series and check the resume point and previously unwatched episodes before applying. Check the result on another device after sync. Existing playback and the shared local store paths remain in place.

Quit Pixa and replace it in Applications with the copy from the ad-hoc-signed ARM64 DMG. Keep the previous DMG and a personal backup. To roll back, undo reconciliation first when practical, then replace the app with Build 2. Older builds can consume watched bitmaps but may discard Build 3's additional inference annotations when rewriting a record.
