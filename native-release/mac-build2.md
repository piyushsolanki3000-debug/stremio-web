# macOS Interface Refinement Edition

Base: c5353fd4f9624dd0d919c71a7d6c3911c0582a90, preserved by pixa-v0.7.1-build1.

Build 1 mixed dashboard rows with a second provider directory, legacy catalogue controls, and separate Library browse state. Provider links went through the embedded Discover hub. Personal rows mutated into grids in place. The Mac-only presentation adapter replaces these entry points while continuing to use existing record, artwork, preference, and metadata interfaces.

## Search investigation

The older Discover topic search uses the queued TMDB client. Dedicated title search uses a separate cancellable XHR. Its request setup and send were unguarded, so a synchronous failure after setting “Searching…” bypassed completion. The path also had no visible retry and reduced network, authentication and response errors to one message. Build 2 guards each terminal path, adds a deadline independent of the XHR timeout, retains cancellation and opens the same title search from Discover. The failure path is reproducible in a fixture. The owner’s original device failure has no captured network trace.

## Recovery and release

The annotated pixa-pre-antigravity-20261223 tag resolves to the original recovery commit. The unfinished Codex interface commits were present on pixa-mac-interface-build2 and retained. Antigravity changes were not used. The monochrome icon comes byte-for-byte from native/AppIcon.png in the accepted Mac source lineage. The build generates the Dock ICNS from that image and bundles the same PNG for the header and About.

Build 2 changes the Mac shell only. It adds no storage migration or service. Home uses its seven-section default, including provider tiles. General catalogue shelves live under Discover Highlights. The runtime rule checks TMDB detail records and drops titles with missing runtime, and recent-activity shelves require applicable release or episode information.

## Upgrade and rollback

Export the personal and encrypted configuration backups first. Quit Pixa, mount the DMG and replace the copy in Applications. The bundle ID stays com.stremiolite.pi.macos and the deployment target stays macOS 13. The package uses ad-hoc signing. For rollback, quit Pixa and replace the app with Build 1 from Actions run 51288148801. Keep the backups available.

## Owner acceptance

- Confirm the Dock and About icon, Home order, two Discover tabs and three Library tabs.
- Open Netflix from Home and Categories. Explore Movies, return to the hub, then return to the original scroll position.
- Scroll Upcoming Movies and provider rows past the first page, and check the runtime and language of selected titles.
- Search The Good Doctor, Breaking Bad, Interstellar, Friends, Tom Cruise, 3 Idiots and Parasite with the existing TMDB key. Try a random query, rapid edits and offline Search with Retry.
- Resize the window, enter and exit fullscreen, check Library resume versus Home direct resume, and play a known local file with subtitles.
- Verify existing credentials, downloads and synchronisation after replacing Build 1.

Fixture screenshots use synthetic posters and mocked TMDB responses. Live service mappings, live Search using the owner's credentials, native fullscreen, hardware playback and battery and memory measurements require a physical Mac. Catalogue results are metadata and can differ from provider entitlements. Provider Originals and award-based collections are omitted where reliable classification is unavailable.
