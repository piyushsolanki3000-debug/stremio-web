# Pixa consolidated release checkpoint

The development branch is `pixa-consolidated-next`, based on `3b2e771c`. The rollback installers are from GitHub Actions run 52480070470. This checkpoint is source work in progress.

## Implemented in this checkpoint

- iPad Home can restore a valid cached presentation before the SQLite library reply. The fresh-load preference still bypasses this path.
- The subtitle selector can automatically choose a best available release when an exact match is missing.
- Smart Auto accounts for source arrival and keeps unknown-resolution compatible sources as secondary fallbacks.
- Native packages resolve the bundled Skip Intro catalogue through the native bridge, including episodes with mapped TMDB and IMDb identities.
- Optional playback check-in counts active viewing and exits through the existing player close path after 60 seconds without confirmation.
- Individual legacy Watch History clearing records a dated deletion marker and removes prior matching history and resume state, with a test for preserving later rewatches. Cross-device application and journal/session deletion behavior still require end-to-end validation.

## Verification and remaining work

Focused discovery, playback check-in, progress, journal sync, cloud sync, and staged native Skip Intro fixture checks passed locally. Native Apple compilation, installable artifacts and device validation are pending. The generated iPad Chromium shell passed provider, offline Home, journal, filmography and credits-handoff checks. The preceding run had used an unfinished staging directory. Browser timings are fixture results only.

Complete two-view journal retention per media identity, embedded subtitle styling parity, and complete journal backup and recovery. Audit the other Phase 2 requirements against the latest accepted source before labeling the release complete. Verify legacy credential isolation, subscription filtering, English audio and the working decade dropdowns. VLC battery-efficiency work remains deferred.

Start by running the iPad staging recipe in `.github/workflows/pixa-skip-intro.yml` under a new scratch build directory. Run the full native shell regression suite, finish the pending features with isolated data fixtures, then build and verify iPad, iPhone and Mac artifacts. Preserve the current accepted installers for rollback and leave the web deployment untouched.
