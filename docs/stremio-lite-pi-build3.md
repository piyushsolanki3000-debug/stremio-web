# Stremio Lite PI v0.6.0 Build 3

## Upgrade

Keep PI's existing effective bundle identifier and Apple ID in Sideloadly. Install the new IPA over Build 2 without uninstalling. Export a backup beforehand. The SQLite schema, PI profile ID, bundle ID, and existing add-on and cloud Keychain entries are unchanged. The new subtitle key uses a separate Keychain item.

Stable Build 59 remains at `139793ce066c9c920962e3cf5859bf967771bae3` and its original [rollback tag](https://github.com/piyushsolanki3000-debug/stremio-web/tree/pre-independence-stable-ipad-v0.5.2-build59). [PI Build 2 rollback IPA](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/50982221580/artifacts/17515420904)

## Changes

- Posters keep a layout box before they load. Build 2 hid the image with `display:none`, preventing the intersection-based request from starting. PI cards and inherited Library tiles use a bounded shared resolver, retry TMDB artwork at a smaller size and map imported IDs through TMDB when missing. Successful URLs use a bounded local cache. Successful posters hide their placeholder label. A title remains visible when artwork is missing.
- Recommended and Liked cards no longer show permanent text actions. Hold a poster, use its Actions button, or invoke the context menu with Shift+F10 or the context-menu key. Motion cancels the gesture and a hold suppresses the follow-up tap. Manage dismissals in Recommendation Settings.
- Library membership, likes and progress remain separate. Library, Discover and regular Search use a size-based grid. Search Trending allows the parent to scroll instead of clipping rows. Title actions share a circular treatment. Related and collection sections use a common outer inset.
- The existing YouTube popup keeps its documented controls and a native Expand/Compact action around the same video view. Expand provides a larger video surface without restarting playback. True YouTube fullscreen and seeking depend on the provider and legacy WebKit.
- Independent Add-ons Manager remains the operational registry. The old Stremio settings entry is hidden and optional Trakt migration lives under Advanced migration tools. There are no additional paid services.
- Optional Supabase sync is unchanged. MP4/MKV engines, range and quality filters, audio, downloads and battery policy are inherited.

## OpenSubtitles.com

1. Create an OpenSubtitles.com API consumer and obtain your own key. Open **Settings → Subtitles**, save the key and test the connection. The app uses the REST API and keeps the key in its own Keychain. [Official OpenSubtitles.com API documentation](https://opensubtitles.stoplight.io/docs/opensubtitles-api)
2. Set preferred languages as comma-separated language codes. English is the initial value. Search starts alongside playback if configured and uses verified movie or series identifiers, episode numbers and a release hash when present.
3. Open the player subtitle panel and pick an **OpenSubtitles** result from External tracks. Embedded tracks remain separate. PI requests only the selected file, caches its SRT text in memory and shows the most recent download quota in Subtitles Settings when reported. Use Subtitle Off and the existing delay and appearance controls.
4. For a local file, choose a local SRT in Settings before playback and select it from External tracks. The file is held in memory. Use Disconnect to clear the API key.

The native REST client rejects redirects that could forward the API key. Provider-hosted downloads use a separate request without that key. This release supports a configured API key. Optional OpenSubtitles account login, hosted quota behaviour, file-host variations and live API interoperability were not verified.

## Verification and outstanding acceptance

Fixtures exercise the real generated shell with mocked native and provider replies. The browser checks include account-independent startup, membership removal, watched/like independence, poster loading and fallback, normal tap versus touch hold and movement, subtitle discovery, single selection and repeat-use caching. Existing PostgreSQL and sanitizer-backed playback policy checks remain in CI. The visual comparison uses deterministic artwork and desktop Chromium at iPad mini dimensions. It does not establish physical iOS 12 behavior.

Physical checks remain for in-place upgrade and actual SQLite/Keychain retention, all artwork rows on cold launch and reimport, orientation and final Search rows, complete detail alignment, actual trailer seek/fullscreen, live add-on playback, live OpenSubtitles API and synchronization through native seeking, and playback energy. Recommendation ranking is still mainly genre- and preference-led. Related-title affinity and franchise diversification are incomplete. Older inherited artwork paths may differ from the PI card placeholders. Full device playback, Sideloadly renewal and battery benchmarks have not been repeated for Build 3.

On the iPad, confirm the Build 2 record counts and add-ons after upgrade. Test Home, Recently Watched, Liked and service posters before and after restarting. Hold and scroll the same row to verify gesture separation. Rotate while browsing Discover and Search and reach the final row. Test a movie and an episode with authorized MP4 and MKV sources, with both embedded and external captions through pause, seek and next episode. Verify trailer Compact/Expand, then confirm normal usable playback and unchanged backup/restore and local-only operation.
