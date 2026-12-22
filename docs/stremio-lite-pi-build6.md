# Stremio Lite PI 0.6.0 Build 6 for iPad

The package targets ARM64 and iOS 12.0 and retains the bundle identifier `com.stremiolite.pi`. The packaged source is `834a8135969c2fa7a252dc580695ef3c1af3d2a3`. The Build 5 rollback tag is `pi-ipad-v0.6.0-build5-rollback` at `ff759eb86c582bd64dd1641f79dee62f691aa730`. The Stable Build 59 branch and rollback tag still resolve to `139793ce066c9c920962e3cf5859bf967771bae3`.

- [Build and checks](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51068498609)
- [IPA artifact](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51068498609/artifacts/17551391600)
- [Rendered WebKit screenshots](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51068498609/artifacts/17550368722)
- IPA SHA-256 `a0e6f2950d83d8edeb60e5a9b3850d4419ed897b70223b8c1fc1035708341cf5`

## Changes

- The native thumbnail cache accepted responses based on content type, which could admit incomplete image data. ImageIO now validates completeness and thumbnail dimensions before caching or serving it. The shared poster resolver reuses a bounded warm cache, deduplicates requests, limits retries and waits for decoded artwork where supported. Stable Library and Continue Watching cards are reused when their render inputs match. Discover category and related-title artwork use the shared resolver. Cast filmography reserves a consistent poster frame. Landscape artwork and some inherited Highlights paths retain their existing loaders.
- Movie and TV Search cards use the same 126 × 189 point reference dimensions as Home’s Popular Movies cards. People search retains its existing format.
- A late legacy insertion replaced the Library button after the PI title renderer had applied its plus/tick state. The detail renderer now mounts the PI membership action at the point of that insertion, using its existing write, toast and sync paths.
- The native player close button ends the session without a WebKit round trip. The existing checkpoint captures the last position before teardown. The shell restores the prior title and scroll position while sync proceeds separately. AVPlayer and MobileVLCKit engine configuration and the Supabase schema were not changed.

## Verification

Both GitHub Actions jobs passed. They covered native complete and truncated thumbnails, IPA packaging and verification, Chromium and WebKit rendering and fixtures, sanitizer-backed playback policies, and PostgreSQL sync schema and account isolation. The downloaded IPA passed ZIP integrity and checksum verification. Its Info.plist reports version 0.6.0, build 6, bundle identifier com.stremiolite.pi, and minimum OS 12.0.

The rendered screenshots show plus and tick on both a movie and a TV title. A local Chromium fixture revealed a warm cached thumbnail in 6 ms with zero additional native thumbnail requests on that revisit. A separate mocked close event saved the final 42-second position and returned to the detail page. These are fixture observations. Comparable baseline timings and physical A7 measurements are unavailable.

## Upgrade and physical acceptance

Export a PI backup, retain the Build 5 IPA, then extract the Build 6 IPA from its artifact ZIP and re-sign it in Sideloadly using the same Apple ID and effective bundle identifier as the current PI installation. Install it over Build 5 without uninstalling. Build 6 requires no Supabase schema changes.

1. Confirm the existing local profile, Library, preferences, add-ons and cloud configuration survived. Toggle Library membership for a movie and a TV title and confirm changes after relaunch and sync.
2. Open Home, Discover, Library, Search, related titles and Cast filmography from cold start and again after switching tabs. Check scrolling in both directions and confirm that a slow or interrupted download leaves a complete poster or its placeholder.
3. Play MP4, MKV and an existing offline download. Check audio tracks and subtitles, close using X, confirm immediate audio stop, correct resume and restoration of the previous scroll position. Repeat across several episodes.
4. Compare cached artwork, tab switching and playback exit against Build 5 on the same iPad. Check memory across repeated navigation and measure battery under equivalent sustained playback conditions.

Physical iPad installation, Sideloadly upgrade, live project synchronisation, real playback and audio teardown, legacy artwork rendering, memory and battery remain to be verified.
