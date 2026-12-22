# Stremio Lite PI v0.6.0 Build 2

## Upgrade and rollback

Build 2 retains bundle `com.stremiolite.pi`, the Build 1 SQLite database and table, profile ID, and Keychain entry. The additional fields are optional JSON properties, so old rows remain readable. Export a personal backup before re-signing. Use the same Apple ID and effective app ID in Sideloadly and install over Build 1 without uninstalling it. Keep Stable Build 59 installed separately.

- [PI Build 1 source](https://github.com/piyushsolanki3000-debug/stremio-web/commit/a52512997a48ebdf5944f8f8652a0f47f12f4673)
- [Stable Build 59 rollback tag](https://github.com/piyushsolanki3000-debug/stremio-web/tree/pre-independence-stable-ipad-v0.5.2-build59)

## Personal data

- The Library icon uses an explicit SQLite membership update and updates the existing controls in place. Removing membership retains likes, watched state and progress. The In Library tab includes unfinished playback and a separate collection of added titles. Liked includes independent movie/TV filters, sorting, batched rendering and unlike.
- Manual movie watched changes get a separate viewing timestamp without fabricating a playback offset. Unmarking suppresses the movie from Recently Watched and retains earlier history. Existing episode progress and watched actions are retained. A series-wide watched action is not implemented.
- Home and Discover use the same recommendation candidate filter and weighted genre ranking. Original language defaults to English. Recommendation settings support preferred genres, dismiss, undo, refresh and reset. Reset retains likes and playback records.
- The collection selector scrolls horizontally. It has more than 25 configured categories, with language and genre rules, and incremental collection browsing. Sitcoms use a sitcom keyword with excluded Talk, Reality, Soap and Kids categories. Completeness depends on TMDB keyword coverage.
- The portable schema-1 backup carries newer fields and recommendation preferences alongside old rows. Import previews and merges. Replace restore writes a pre-restore snapshot. Keep external files for long-term recovery. App deletion can remove local records.

## Read-only migration

In **Settings → Independent Data**, open the Stremio Library or Add-ons form and paste an auth key obtained on another device. The password-style field is cleared on submission. The PI bridge only permits the two specified Stremio reads. Review the preview before committing. JSON import remains available, including compatible Stremio rows and Trakt event arrays.

For Trakt, use a user-authorized access token from an officially registered Trakt OAuth client. Register the client in the Trakt API settings and complete its supported OAuth flow on a modern device. In PI, open **Read Trakt Data** and enter that client ID and authorized access token. PI reads history, watchlist, ratings and available playback data through paginated GET endpoints. A partial read is disclosed before preview. Unmatched IMDb records are counted. Keep source exports for manual correction. PI does not launch OAuth device authorization, store these temporary tokens or write to a Trakt account.

For add-ons, use **Settings → Add-ons Manager** and a compatible private HTTPS manifest URL. The URL is cleared from the input after submission and kept in the PI Keychain. Test connection and enable the provider. Actual token-bearing add-on requests, TorBox configurations and iPad playback require device testing with an authorized provider.

## Optional Supabase configuration

Use a user-owned Supabase project. The public plan currently advertises a 500 MB database and 50,000 monthly active users, and free projects can pause during inactivity. No project was provisioned. Legacy iOS TLS and hosted auth are pending device validation. [Supabase pricing](https://supabase.com/pricing)

1. Run [the SQL migration](../pi/supabase.sql) in the project's SQL editor. It enables read RLS and restricts writes to a revision-checked RPC scoped to the authenticated user.
2. Enable password authentication and create a user account through the dashboard or permitted signup flow. Complete any email confirmation using a modern device.
3. In PI **Cloud Synchronisation**, supply the project's `https://PROJECT.supabase.co` URL, publishable or legacy anon key, and account credentials. Never paste a secret or service-role key. Connect and choose **Sync Now**.
4. PI stores the refresh token in its own Keychain. Disconnect clears the token and preserves the local database. This app has one linkable local profile and retains its cloud account association after disconnect.

The adapter exchanges personal records through versioned REST/RPC requests. It pulls changes by revision, detects writes that occurred after the known revision, and derives pending changes from local records and their last acknowledged state. Membership removal is a tombstone, while eligible watch events are merged by stable keys. Conflict resolution uses modification dates and retains the locally held position on ties, never the largest time offset. Reconnect and retry manually. Artwork caches, downloads, add-on configuration, and third-party credentials are excluded. Full backup replacement is local and does not propagate deletions of all omitted records to cloud.

## Verification scope

Automated browser fixtures cover local startup with legacy services blocked, version-1 record shape, membership add and remove, independent liked and watched state, manual viewing timestamps, basic TMDB episode mapping, genre scoring, migration field normalization, private-field screening, and cloud config and conflict helpers. PostgreSQL fixtures exercise two identities, RLS, unauthenticated denial, stale writes, retries and membership tombstones. The ARM64 workflow verifies package structure, deployment target, signing and framework linkage. The inherited host clock and battery policy tests are sanitizer-backed.

The movie/TV recommendation model remains genre-led and does not fully rank actors or directors, produce title-level explanations, deduplicate franchises, or verify all dates. Recently aired TV uses the TMDB episode-date discovery filter and does not independently verify and sort every latest episode. The new placeholder treatment covers PI-owned tiles; older inherited artwork paths and grid alignment need device review. Direct Trakt and Stremio migration, server pagination formats, trailer seek and fullscreen controls, hosted Supabase auth and token renewal, SQLite upgrade, playback, battery, and Sideloadly renewal need physical or live verification. There is no guaranteed restoration of unmatchable source records or complete episode-level import across providers.

## iPad acceptance

Upgrade over Build 1 with a backup. Confirm the original record counts and retained downloads. Add, remove and re-add a title without reopening its page. Like then remove it from Library, and check the Liked tab keeps it. Mark watched and unwatched without playing it, then check Recently Watched and resume consistency. Exercise Discover recommendations, languages, collections, sorting and scrolling in both orientations. Preview live migrations separately using authorized test credentials. Test trailer seek and full-screen, and compare MP4/MKV, audio, subtitles and battery behaviour with Stable Build 59. Run Supabase first with disposable fixture records and two separate test accounts.
