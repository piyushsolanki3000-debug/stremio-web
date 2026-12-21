# Legacy iPad trailers in build 59

Build 58 on native-ios12-efficiency was produced from 0963ad521ab15cbedd8201688f4ef032d769d80b by Actions run 49251261065. Its discovery and title trailer route used a hosted page without IFrame API events. Its Extras route put the iframe directly under a file-backed WKWebView. The latter had no explicit application referrer. A popped-up but blank player by itself cannot distinguish identification, YouTube embed rules, network problems or legacy WebKit compatibility.

Build 59 routes every YouTube trailer and extra through one temporary native WKWebView. The main method uses the installed bundle identifier as the HTTPS base URL and the IFrame API origin. A potentially recoverable startup failure can retry once with the documented direct embed HTTP Referer. Watch and copy buttons use the original official YouTube watch URL. The diagnostics record playback only after an advancing media clock.

## Configuration

Edit trailer-config.json at the root of the dedicated ipad-trailer-config branch. It is read from the official GitHub raw HTTPS endpoint, independently of the web application. Preserve exactly these four keys:

- version: schema version 1
- timeout: integer 10–25 seconds, default 15
- retryDirect: boolean, default true
- external: boolean for the Open in YouTube button, default true

The app checks at most once per 24 hours when opening a trailer. Changes apply on a subsequent open after a valid fetch. Failed or invalid responses keep the cached valid values or the bundled defaults. The config contains no executable code or host overrides. Settings cannot make YouTube's scripts compatible with an older WebKit or lift publisher restrictions.

The desktop WebKit smoke test exercises public trailer and control embeds and reports real playback evidence separately from readiness. It cannot establish playback on physical iOS 12.5.8. On the iPad, verify an older movie trailer, a recent TV trailer, an extra, and repeated opens. Copy Trailer Diagnostics after a failure or successful playback. Keep Build 58 available for rollback.
