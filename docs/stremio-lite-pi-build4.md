# Stremio Lite PI v0.6.0 Build 4

## Update and rollback

Bundle ID `com.stremiolite.pi`, version 0.6.0, build 4, iOS 12.0 minimum, ARM64. Export a personal data backup, then install over Build 3 with the same Apple ID and effective bundle ID in Sideloadly. Leave the installed app in place during the update to preserve its sandbox. This release adds a transactional SQLite outbox migration and retains the existing profile, media, and Keychain entries. [Build 3 rollback IPA](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/50991434546/artifacts/17518612393)

Stable v0.5.2 Build 59 and its tag still point to `139793ce066c9c920962e3cf5859bf967771bae3`. [Stable rollback](https://github.com/piyushsolanki3000-debug/stremio-web/tree/pre-independence-stable-ipad-v0.5.2-build59)

## Supabase setup

1. Open your own Supabase project and run the complete [SQL setup script](../pi/supabase.sql) in SQL Editor. It adds the table or updates the existing table in place, grants only authenticated read access subject to owner RLS, and restricts writes to the revision-checked RPC. It requests a PostgREST schema cache reload. Running the script again retains existing rows.
2. Confirm that `public` is exposed in your project's Data API and email/password authentication is enabled. Create or use a confirmed user account.
3. In **Settings → Cloud Synchronisation**, enter the project root `https://PROJECT.supabase.co`, a publishable or legacy anon key, and the account email and password. Connect, then tap **Sync Now**. The app accepts common pasted auth or REST suffixes and normalizes them. A public client key is sufficient.
4. If sync fails, capture the `endpoint, HTTP status, and error code` shown in PI. A 404 on `/rest/v1/pi_records` or `/rest/v1/rpc/pi_push` means you should verify that the table or RPC is available through PostgREST in the selected project. A 404 on the auth route is a separate path. The Build 3 device response body was unavailable, so its exact failure is unconfirmed.

Authentication and database sync have separate status. PI shows the authenticated account, last success, pending count, and upload/download counts. Edits enqueue transactionally in SQLite. Sync uses revision-checked writes and owner-isolated reads. A compare-and-swap avoids replacing a local record set changed while a pull was in flight. The app retries transient failures with debouncing and backoff, and defers work if media is playing. Reported pending count covers library-record operations; preferences are tracked separately through their last acknowledged state. Local restore remains a local operation and omitted records in a full restore do not become cloud deletion tombstones. Library removal uses a membership tombstone; unrelated progress and preferences carry separate timestamps.

## OpenSubtitles

Keep the existing configured API key. Under **Settings → Subtitles**, test the connection and optionally sign in with your OpenSubtitles.com credentials if your account requires it. Session tokens are held in Keychain and the UI clears the password on submission. The native provider uses the official REST login, search, and download routes, and accepts only approved account API hosts. It follows verified file-host redirects with a fresh request carrying no API credentials. For authenticated API requests, only same-host canonical path redirects can carry headers. Error messages distinguish the API endpoint from the file fetch.

In Build 3, the redirect handler refused every redirect, so a valid HTTPS download redirect could surface as HTTP 301. The exact device endpoint and Location header were unavailable. Host probes reached the search and download routes, and no authenticated live subtitle download was performed. [Provider documentation](https://opensubtitles.stoplight.io/docs/opensubtitles-api)

## Changelog and acceptance

- All four title actions share explicit legacy-compatible 46-point circle styling, 1-point borders, 23-point corner radii and centered 22-point SVGs. The preference action cycles neutral, liked, disliked and neutral. Legacy likes migrate when read or updated.
- Genre weighting adds positive and negative preferences, with exact disliked IDs excluded in the tested Home and Discover candidate filtering path. Candidate affinity remains largely genre-led, and filtering of all inherited title-detail Now/More Like This paths needs further work.
- Catalogue context buttons and custom holds were removed. Library Continue Watching retains playback timestamps while removing its progress display. Home Continue Watching retains progress. Curated Collections uses one dark dropdown with the existing options. Main catalogue grids use per-container flex widths, and orientation/resize events trigger a remeasure.
- Added SQL migration and revised sync state, route diagnostics and record conflict handling. No private provider credentials travel in the ordinary record payload.
- Add-ons Keychain and playback engines are unchanged.

Chromium and Playwright WebKit fixtures verify all four button rectangles, radii, border widths, alignment, preference cycles, popup absence, poster fallback, subtitle selection and caching, and an empty-cloud upload/repeat/download round trip. PostgreSQL fixtures check RLS, stale revisions, membership tombstones and retry idempotence. The WebKit engine is newer than iOS 12; captures show fixture artwork and data. Physical iPad testing is still needed for the in-place upgrade, installed add-ons, true appearance and rotation, live authenticated OpenSubtitles search/download/seek, and hosted Supabase auth, upload, offline recovery and download. No measurements establish Build 4 battery or device playback performance.
