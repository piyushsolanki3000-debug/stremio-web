# Pixa Web v0.6.0 Build 1

Pixa is a static browser edition built from the independent PI desktop shell and the original browser player. The build writes to a separate directory and does not deploy or change existing applications.

    python3 pixa/build.py /absolute/path/to/dist

Use HTTPS for deployment. For local testing, serve that directory over HTTP on localhost. Keep the entire output together. The web manifest and service worker use relative paths, so an isolated subdirectory works too.

## Set up Pixa

1. Open Settings and choose Device Configuration Transfer to review an encrypted PI file and import selected services. Enter the transfer password when prompted. Existing cloud settings are preserved.
2. In Cloud Synchronisation, use your existing Supabase project root URL and publishable or legacy anon key. Sign in as your existing account and use Sync Now. The Web client uses the existing `pi_records` and `pi_push` contract. Use a separate browser profile for separate accounts.
3. To install, use the browser’s install option when shown. In Safari on Apple mobile devices, use Share → Add to Home Screen where offered. Standard browser access works without installation.
4. Use Personal Data Backup to keep a copy outside the browser. Browser site storage is origin-scoped and can be cleared or evicted. Configuration is kept in the browser and has none of the isolation guarantees of a native Keychain. Use only a trusted browser profile and preview origin.

## Branding

The supplied master is `brand/Pixa-App-Icon.png`. Favicon, Apple touch, standard and maskable PWA icons derive from that master. The maskable icon adds dark padding. Theme variables live in `pixa.css`. The primary palette is navy `#0B0B14`, secondary `#11111D`, surface `#171726`, violet `#743CF5`, blue `#315CF5`, cyan `#09BDF5`, magenta `#D63AF2`, foreground `#F5F4FA` and secondary text `#AAA7BC`.

## Compatibility and acceptance

- The browser uses its own media decoder and exposes audio track selection only where the browser makes tracks accessible. H.264 MP4 is exercised with a synthetic fixture. MKV, HEVC and HDR are browser-, hardware- and source-dependent. The build contains no browser remuxer and offers file downloads where browser policy permits.
- The browser must be able to contact each configured provider directly over HTTPS. Cross-origin requests require approval from the service via CORS. There is no credential proxy or always-on server. OpenSubtitles availability depends on its browser CORS policy and account configuration.
- Check the owner’s encrypted transfer file, provider source selection, subtitle delay, fullscreen, real cloud round trips on an isolated profile, and PWA installation on each device. Verify legacy iOS 12 Safari separately. Headless WebKit and responsive screenshots do not replicate older Safari or physical playback.
- Check scrolling in Home, Discover, Library and title details. Confirm Home Continue Watching resumes directly and Library Continue Watching opens details. Confirm offline access to cached shell and local records after visiting online.

Automated browser fixtures use synthetic records, credentials and media. They do not access the owner’s Supabase data.
