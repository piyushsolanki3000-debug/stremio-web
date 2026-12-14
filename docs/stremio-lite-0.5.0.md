# Stremio Lite v0.5.0

Build 55 retains `com.stremiolite.legacy`, the native signing workflow and the iOS 12.0 minimum deployment target. The target device is iPad mini 2 on iOS 12.5.8.

| Area | Implementation and verification |
|---|---|
| Loading and fullscreen | Playback uses the landscape mask and requests UIKit rotation. The existing rotated landscape canvas covers portrait transitions. UIKit hides the status bar while a playback controller is attached and restores the browsing preference on exit. Loading shows aspect-fit artwork and cancel, with manual source access where available. Confirm the physical transition and rotation-lock behavior on iPad. |
| Episodes | The native panel opens at the current episode. The season menu expands on demand, collapses after selection and lists Specials last. Progress appears along the thumbnail edge. Browser bridge checks verify season selection, Specials artwork, seek ordering and skip dispatch. Verify native scrolling and touch handling on device. |
| Watch History | Settings previously called the cloud mark-unwatched path. History display now has a local, account-scoped suppression ledger. Individual and bulk clears preserve watched bits, resume positions, library, downloads and diagnostics. Stale cloud data cannot restore suppressed entries on the same installation. Other devices retain their own history display. A new verified completion on this installation restores that entry. |
| Engine routing | Local inputs use a 64-byte container signature. Remote inputs with no format hint use a bounded, cancellable range probe. Hinted streams avoid an extra startup request. ISO media and HLS use AVPlayer compatibility checks. Matroska uses VLC to keep embedded tracks. Existing AVPlayer-to-VLC and source fallback remain. Verify representative H.264 MP4, MKV, HLS, multi-track sources and slow seek points on-device. |
| Sync and upgrade | Completion, cross-episode progress and offline playback handoff passed fixture checks. Existing storage keys remain in use. Verify installing over v0.4.1, live two-device updates, automatic episode transitions, local history after reconnect and real offline playback. |

## Decoder and battery findings

VLC continues to request hardware acceleration with `--avcodec-hw=any`, using the existing MobileVLCKit version and network buffer. Apple playback continues to use AVPlayerLayer. The app can query VideoToolbox device capability and observe playback counters, but neither AVPlayer nor the linked libVLC interface exposes its active VideoToolbox session here. Hardware capability, a request for hardware acceleration and the selected decoder are distinct observations. Actual hardware or software decoding remains unavailable for these sessions.

Diagnostics record the selected path, route reason, fallback reason and startup duration. Version totals and prior sessions remain intact. Native captions skip per-tick work for empty tracks. The existing five-second routine bridge cadence and immediate seek, credits and close messages remain in place. The 449 outbound and 85 inbound messages from v0.4.0 include more than playback progress. Current diagnostics are needed to measure the net difference. The historical 13.2%/hour sample was short and used lower brightness. None of the v0.5.0 battery objectives has been measured.

## Lossless remux experiment

`native/experiments/remux-h264.py` is an opt-in workstation experiment that uses FFmpeg and FFprobe on local files. It does not ship in the IPA. A generated H.264 fixture preserved the Annex B video SHA-256, resolution, frame rate and both AAC tracks. A subtitle-bearing fixture was rejected and produced no output. The short Linux run is a stream-integrity check, not an iPad performance benchmark.

A production experiment would need incremental demux and fragmented MP4 delivery, a validated seekable index, range and redirect handling, retained subtitle and audio selection, and cleanup under cancellation. The current workstation prototype requires local input and an output file. Direct VLC remains the app path for MKV. A controlled same-device comparison of equivalent 1080p streams is needed before enabling remuxed AVPlayer playback. Compare startup latency, seeks, dropped frames, bridge counts, memory, and battery at fixed brightness.
