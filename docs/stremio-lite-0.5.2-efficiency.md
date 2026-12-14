# Stremio Lite 0.5.2 Dedicated Playback Efficiency Edition

The IPA is build 58 from `0963ad521ab15cbedd8201688f4ef032d769d80b` on `native-ios12-efficiency`. Its baseline is `50f6aa840166468ec297eac55d0963414eb71f02`, the source for the successful [v0.5.1 build](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/49216515748). The [previous v0.5.2 build 57](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/49249415377) remains available on the original release history.

## Playback configuration

| Area | v0.5.1 | Efficiency edition |
| --- | --- | --- |
| Compatible MP4 | Direct AVPlayer | Direct AVPlayer with fewer idle clock checks and caption updates |
| MKV | Direct MobileVLCKit/VLC | Same binary and rendering path, with fewer idle clock checks and caption updates |
| VLC decoder and buffering | Hardware acceleration requested with `--avcodec-hw=any`, 2-second remote network cache | Same configuration |
| Native playback clock | 400 ms | 800 ms during quiet streaming. 400 ms for startup, buffering, visible controls, seeks, external captions, and nearby skip or completion boundaries. Existing cadence for offline playback |
| WebKit | Playback isolation and throttled progress delivery | Same isolation and progress guarantees, including immediate state delivery for critical actions |
| Source preference | Compatible direct MP4 preferred when comparable | Same preference with optional device-local Battery Saver, default OFF |

The quiet-clock cadence halves scheduled checks from 150 to 75 per minute while that state applies. This is a change in scheduled checks. CPU, battery, and dropped frames require device measurements. Caption rendering now bypasses temporary cue collections for single active cues and gaps. Hidden skip controls avoid repeated writes of identical titles. No new decoder flags, filters, frame-copying paths, or buffer changes were introduced. The app hands rendering to MobileVLCKit. Actual decoder use and driver-level copying cannot be inferred from the app-level render path or hardware capability checks. Decoder status remains unverified without reliable runtime evidence.

Battery Saver accepts positively identified supported MP4/H.264 sources at 1080p or 720p and prefers 1080p. It applies to available sources, automatic playback, next episodes and fallback. Changing the local preference keeps the current playback running. Existing local downloads remain playable. Experimental playback paths and their settings are excluded.

## Measurement and acceptance

Battery Efficiency retains earlier records and shows weighted breakdowns for direct AVPlayer MP4, direct VLC MKV, Battery Saver ON and OFF, and 1080p and 720p. It separates everyday playback and controlled benchmark statistics. Brief startup buffering is treated separately from ongoing interruptions. Unavailable metrics are displayed as unavailable. Native CPU usage covers the app process and is normalised to one core.

The reported v0.5.1 VLC sessions yielded about 13.5% per hour weighted over 75.6 minutes, with roughly 23.3% of one core. Their individual battery readings ranged from 8.2% to 20.7% per hour. Different sources, coarse battery readings, charge range, network activity and system processes limit the conclusions even at the same recorded brightness. The AVPlayer reference was 11.7% per hour, 1.3% of one core and 4.9 seconds to start.

Physical acceptance is a 30-minute 1080p H.264 MP4 session through AVPlayer and a 30-minute 1080p H.264 MKV session through VLC on the iPad mini 2 at fixed brightness and comparable network conditions. Record battery, CPU, dropped frames, startup, buffering and memory. Confirm in-place installation over v0.5.1 and spot-check seeking, captions, audio tracks, episode transitions, resume, and saved data. No physical performance target has been verified for build 58.
