# Stremio Lite PI v0.6.0 Build 1

## Baseline and installation

Pre-Independence Stable Edition is Stremio Lite v0.5.2 Build 59, bundle `com.stremiolite.legacy`, commit `139793ce066c9c920962e3cf5859bf967771bae3` and tag `pre-independence-stable-ipad-v0.5.2-build59`. The downloaded baseline IPA declares iOS 12.0 minimum. Its SHA-256 is `39f9a360aacbf25f868cb336fdcd5c690652c7d53ec482e80a7c807af224c2e9`. [Stable workflow](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/50731664894) · [Stable IPA](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/50731664894/artifacts/17408449337)

PI uses `com.stremiolite.pi`, display name Stremio Lite PI, and a PI badge on the original icon. Install its IPA through Sideloadly as a second application with a distinct effective bundle ID. Retain the same Apple ID and effective PI bundle ID for renewals. Ad hoc signing is for packaging. Sideloadly applies the device provisioning profile. Apple Personal Team provisioning commonly limits active apps per device and expires after seven days. Actual limits and Sideloadly compatibility depend on Apple provisioning and the device. Reinstalling or changing the signing identity or effective bundle ID can affect access to the previous sandbox and Keychain. Back up before replacing or deleting the app.

## Architecture

- The original iPad layout and AVPlayer, MobileVLCKit, download, and battery implementations are inherited. The PI build generates separate shell, trailer and app entry-point sources without editing the originals.
- The main-frame-only native message handler serializes datastore operations on one background queue. App-private SQLite holds records keyed by typed media identifier. The UI adapter preserves existing library and completion fields and adds independent likes, explicit watched status and portable viewing events when the existing completion counter advances. Updates are transactional. Current schema is version 1 with one local profile.
- The Keychain holds configured manifest URLs and manifest data under the effective PI bundle ID using a device-only accessibility class. Provider requests use configured HTTPS URLs and the add-on protocol. The manager displays names and action status without displaying private URLs. Temporary media URLs and credentials are outside the ordinary backup schema.
- PI starts with a local profile. The native legacy account bridge accepts only read requests for Stremio library and add-on migration. The normal metadata path uses TMDB with a manually supplied TMDB API key. Existing legacy catalogue-shaped calls are adapted locally to TMDB when supported. Unsupported legacy provider requests through the adapter fail explicitly.
- TMDB external IDs establish an IMDb mapping for a movie or series. A TMDB-only title can retain a typed local ID. Playback source lookup requires a compatible ID and configured add-on. Season and episode numbers come from TMDB season records, including season zero where supplied. Cross-provider numbering exceptions are unresolved and must be checked before selecting a source.
- The trailer modal changes presentation while retaining the existing official YouTube embed and fallback implementation. Embedded playback and quality depend on YouTube and legacy WebKit.

## First use and migration

1. Launch PI. Configure a TMDB key in the inherited metadata settings. Configure each provider in **Settings → Add-ons Manager**. Paste only trusted HTTPS manifest URLs, and test a provider after installation. Providers can be reordered, disabled, replaced, or removed.
2. In **Independent Data**, import a supported Stremio library array, Trakt event array, or PI JSON backup. Optional one-time Stremio reads accept a user-provided auth key in a transient prompt. Add-on migration is separate and saves compatible manifests to the PI Keychain only after confirmation.
3. Read the merge preview before confirming. Import keeps the more recent record by modification date, rather than choosing the greatest playback position. Equal or missing timestamps retain the existing row. History events deduplicate by episode or movie ID, date and optional original event ID. An import reports unresolved records. Keep the source export for later retry of records that lack matching identifiers.
4. Use **Export Personal Data** to save a portable JSON file through the share sheet. Use **Import Personal Data** to merge, or **Restore Backup** to replace after preview. Replacement writes an internal pre-restore snapshot. Configured manifest URLs, provider credentials, signing credentials, TMDB keys and videos are excluded. Re-enter manifest URLs on another device. Export before uninstalling.

## External services and known limitations

TMDB is required for live discovery and metadata. Configured providers are required for streaming and external subtitle searches. YouTube is required for official embedded trailers. TMDB regional service rows use India availability metadata and do not establish access or current OTT availability. No paid resources were provisioned.

Cinemeta and Stremio account services are outside PI's normal request path through the adapter. The inherited shell still contains legacy service code and optional integrations. Some inherited provider-dependent discovery and image features may degrade. The automated blocked-legacy test covers startup and direct TMDB episode mapping with fixtures. It does not establish offline metadata, all Discovery routes, or device playback.

Trakt import supports compatible event rows with explicit IMDb mappings. Full authenticated Trakt migration, preservation of unresolved records in a dedicated queue, per-episode import parity, preferences from third-party exports, and original date coverage for all Stremio data formats remain incomplete. The native store does not add cloud replication, a profile picker, or a sync status dashboard. Backup captures selected settings and library-associated personal data. It does not restore secret add-on configurations or every user preference.

Recommendations currently use genre signals and the configured weights 40/30/20/10 across likes, watched state, resume activity and library membership. Candidate ranking and curated collections are initial implementations. The recent-TV query uses TMDB episode air-date filtering. It does not guarantee verified latest-episode dates or newest-air-date ordering for every show. Discover recommendations and the preference/history model need broader feature-parity testing.

## Cloud evaluation

Supabase offers a REST and authentication approach that can avoid a modern native SDK on iOS 12. Its public free plan currently advertises a 500 MB database and 50,000 monthly active users. Free projects can pause during inactivity. No production project or credentials were configured. Legacy-device TLS, session refresh and multi-client conflict behavior remain unverified. There is no cloud synchronization in this package. [Supabase pricing](https://supabase.com/pricing)

A future cloud adapter needs per-user RLS, device-stable mutation IDs, server-assigned revisions, tombstones and refresh tokens in Keychain. Keep library membership and progress changes independent and append viewing events by stable event ID. Use server revision order after resolving an offline conflict instead of comparing playback offset magnitude. Sync only essential personal fields. The app-private offline database and explicit backup remain usable regardless of provider.

## Reproduce and validate

On the same Intel macOS runner as the stable branch, run `python3 Vendor/MobileVLCKit/fetch-vlckit.py` and `bash pi/build.sh`. The workflow verifies the ARM64 slices, minimum iOS version, MobileVLCKit linkage, archive integrity, ad hoc signature, lack of custom entitlements and lack of an embedded provisioning profile. The linked library remains the pinned baseline version and retains its notices.

The shell test uses generated HTML with mocked native replies and TMDB HTTP responses. It checks startup while legacy domains are blocked, special and normal episode identifiers, duplicate-resistant merge, latest-record position handling, ranking, HTTPS manifest validation and export field screening. Host C policy tests exercise the inherited playback clock and battery accounting. These tests do not confirm physical installation, side-by-side renewal, A7 hardware playback, actual third-party requests, actual Keychain persistence or battery improvement.

Physical acceptance should start by installing beside stable, then relaunching PI offline and checking local records. Follow with TMDB browsing, manual provider setup, MP4 and MKV playback, resume and completion, audio and subtitles, Downloads, trailer playback, migration preview, backup export and restore, and comparison of fixed-brightness sessions against Build 59. Keep Stable installed until PI data and operation have been independently verified.
