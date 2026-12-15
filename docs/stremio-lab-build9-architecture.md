# Stremio Lab 0.5.9 Build 9

## Selecting and testing the candidate

FSPlayer Apple-native compatibility remains the default engine. Enable **Experimental compressed-sample MKV** under Battery and playback diagnostics, then reopen the source. This switch applies only to MKV, is independent of the compatibility renderer setting and is off on an existing installation until explicitly enabled. A failure leaves the experimental engine selected and reports an error. Turn it off and reopen the source to compare with Build 8. Battery Saver and the AVPlayer MP4 route retain their existing behavior.

For each engine, play the same 1080p H.264 AC3 MKV from the same position at 37% brightness with Battery Saver off. Capture 75 seconds using Lightweight profiling. Compare startup, total process CPU, memory, audible sync and visible cadence. If investigating attribution, repeat with Detailed profiling and use Instruments with the matching UUIDs to inspect technology-specific workers. Check pause/resume, backwards and forwards seeking, subtitles and reconnect behavior outside the profiling window. Use compatibility mode for embedded subtitles, alternate audio tracks or format exceptions. The experiment uses the first supported best audio stream and currently skips embedded subtitle packets. External subtitle controls remain in the player.

Do not extrapolate hourly drain from this window. Compare battery in a later controlled 30–60-minute run with profiling off. The goal remains 8%/hour at original 1080p quality. Build 8 and Build 9 performance are unverified on A7.

## Independent playback path

The narrow candidate uses a standalone libavformat Matroska input and sends compressed H.264 access units from decode order into AVSampleBufferDisplayLayer. It preserves avcC, packet PTS and available DTS, sample duration and keyframe flags. Before a seek target it submits reference pictures tagged DoNotDisplay. Known BT.709, range and pixel aspect metadata are passed to Core Media. H.264 above 1920 × 1088, unsupported audio and unsuitable timestamps fail explicitly. The candidate does not instantiate FSPlayer or IJKPlayer and does not use their scheduler, video decode queues, Metal renderer, or display link. It shares the existing pinned FFmpeg libraries through the compatibility framework to avoid shipping a duplicate FFmpeg.

A serial demux worker reads one pending packet and parks on the corresponding Apple renderer readiness callback. Work yields between bounded batches. Compressed packet memory is copied once into an owning CMBlockBuffer and bounded per packet. The candidate avoids application-side CVPixelBuffer work entirely. Apple owns the decoder, decoded surface memory and display cadence. AC3/AAC are decoded with libavcodec and converted at the source sample rate to stereo PCM for AVSampleBufferAudioRenderer. AVSampleBufferRenderSynchronizer drives both outputs from the same timeline. Keyframe seeks clear the pending readiness callback, flush both renderers and the audio decoder, invalidate stale generations and prime again. A callback accepted by either renderer is not evidence of physical scanout. DRM, unusual interleave, and queue recovery are not qualified.

The new engine uses existing FFmpeg HTTPS, the packaged trust roots, TLS verification and cancellation deadlines. It does not log URLs to the public diagnostics. Apple-native networking, robust underrun/reconnect recovery inside the new engine, switching audio tracks and embedded subtitle output remain unimplemented. No independent VideoToolbox callback engine or smaller FFmpeg distribution is shipped. The compatibility route remains available for all existing features.

## Decoder evidence

The pinned FSPlayer code opens the VideoToolbox hardware device, advertises only AV_PIX_FMT_VIDEOTOOLBOX from get_format, and rejects decoded output in another pixel format. The corresponding FFmpeg 8.1.2 source builds the VideoToolbox decoder specification, creates a VTDecompressionSession and receives decoded output via callback. Where the SDK symbol is not available to its source, FFmpeg supplies a CFString key spelling. That implementation detail does not prove Apple guarantees the key on iOS 12. The Build 9 candidate does not copy that technique, link newer decoder verification keys, or provide a software video decoder fallback. The system-managed decode behind the sample layer remains unverified. [FFmpeg VideoToolbox source](https://github.com/FFmpeg/FFmpeg/blob/n8.1.2/libavcodec/videotoolbox.c)

Detailed profiling adds demux-caller, audio-caller and compressed submission-caller CPU time. Those figures omit Apple-managed workers and never include blocked I/O as caller CPU. The existing process/thread snapshots retain separate unmatched and unattributed time. The 95% attribution target remains unverified.

## Distribution

Build 8 rollback is `lab-v0.5.8-build8` at `59ef64fb69adda70a422d0e5b5315bd0bd8ce150`. The existing Lab bundle ID, download storage, settings and account bridge remain in place. Intel CI compiles the candidate and packages its new source files in the explanatory LGPL framework patch. The included LGPL notice identifies the pinned FSPlayer source and toolchain. Host decode fixtures exercise file structure, timestamp ordering, seeking and audio tracks. The iOS presentation and audio output require device verification.
