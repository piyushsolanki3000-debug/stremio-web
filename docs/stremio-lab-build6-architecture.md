# Stremio Lab 0.5.6 Build 6

Build 5 remains available at tag `lab-v0.5.5-build5` and commit `5094b7ceb64d432dccd7ebffe39d1b1862e67949`. Its GitHub Actions run is [49455400037](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/49455400037).

## Playback architecture

| Stage | Metal baseline | Apple decoded-sample experiment |
| --- | --- | --- |
| Container, HTTPS and audio | Existing FFmpeg and FSPlayer | Same |
| H.264 decoding | Hardware required, VideoToolbox output checked | Same |
| Presentation clock | FSPlayer audio master and deadline scheduler | Same, with due frames submitted for immediate display |
| Video rendering | Wrap NV12 planes and draw into a Metal drawable | Wrap the decoded image buffer in a Core Media sample and enqueue it on an inline `AVSampleBufferDisplayLayer` |
| Subtitles | Existing Metal and native UIKit overlays | Transparent Metal overlay for embedded subtitles and existing UIKit overlays |
| Seek and lifecycle | Existing FSPlayer behavior | Discard pending native samples at seek and background boundaries, then resume with the FSPlayer seek lifecycle |
| Unsupported presentation | Existing Metal checks | Explicit error for unsupported rotation, pixel aspect ratio or pixel format |

The experiment eliminates application-side video texture binding, video shaders and Metal video submissions. Its subtitle render pass is separate. Apple controls the internal composition and copies, which iOS 12 does not expose here. The sample buffer retains the decoded pixel buffer across enqueue. Backpressure returns control to the existing frame deadline path instead of accumulating an additional application queue. Decoder output and display-layer rendering status gate startup, along with confirmed resume and post-seek renderer readiness. Layer rendering status is not a screen scanout count.

Choose Apple decoded-sample presentation in the Lab playback experiment settings before opening a source. Metal is the default. The experiment is restricted to unrotated square-pixel 8-bit NV12 output. The actual path is exported with the session. MP4 continues through the existing AVPlayer routing and interface.

## Investigation and instrumentation

The supplied historical figures are 23.3% native CPU for the Build 4 profile and 25.7% for Build 5, with different instrumentation. Build 4 recorded 17.9%/hour in everyday use. A controlled long-duration Build 5 battery result and complete Build 5 JSONL export were unavailable. These figures do not identify a regression in any individual function.

The Build 4 read-thread result and unresolved native thread work remain the primary CPU questions. The detailed profile reports sampled operation CPU and elapsed time separately, thread CPU and execution context with queue labels where observable, process reconciliation and Instruments events. `av_read_frame` samples include demuxer and input-layer work and cannot resolve TLS or EBML costs separately. AVIO bytes count data seen by the demux input and are not network socket wakeups. Thread labels are not proof of code ownership. Apple-managed threads with unavailable stacks remain unresolved. The 75-second lightweight mode records comparative native process CPU without running detailed thread and operation profiling. A profiling-disabled session still has the existing battery diagnostic CPU measurement. Direct hardware-session property verification remains unavailable through the bundled decoder interface. VideoToolbox frame output, hardware requirement, and session-property availability are separate evidence.

Host FFprobe tests with `+noparse+nofillin` changed packet timing on the 1080p AC3/AAC multi-track fixture and 720p AAC discontinuity fixture. For example, the 1080p third video packet has a DTS of zero through the normal path and loses this generated timestamp under parser bypass. Keep timestamp filling and parser behavior until a stream-specific candidate proves equivalent. The optional existing packet-reuse toggle still allows baseline comparison.

A separate demux/decode engine, custom URLSession AVIO, and OpenGL ES backend are absent. Custom AVIO needs bounded synchronous bridging to FFmpeg with validated range semantics, authentication, redirects, cancellation and retry. The current OpenGL ES path would need an independent NV12 texture-cache and embedded subtitle parity test on A7. Compressed samples through the display layer were excluded because that interface does not enforce or report this application's hardware-only decoding policy. The shipped decoded-sample backend keeps explicit decoder control. No remuxing, transcoding or alternative audio engine was added. The workflow retains matching debug symbols and corresponding LGPL source material.

## Validation and physical iPad acceptance

Host checks cover the native policy suite with sanitizers, packet ownership/reuse with address and undefined behavior sanitizers, fixture demux/decoding at 1080p and 720p with AC3, AAC, embedded subtitles and a timestamp gap, source eligibility, account-write isolation, Battery Saver, completion and subtitles. Host decode of the VP9 fixture verifies fixture integrity only. Apple Metal shader compilation, archive and signing checks run through the Intel macOS workflow. The host suite provides no A7 rendering or power measurement.

1. Install Build 6 over Lab Build 5 and confirm preferences, downloads, history and isolated account behavior. Verify direct MP4 playback.
2. Use the same 1080p H.264 AC3 source at 37% brightness and start from the same playback position. Run 75 seconds on each renderer in lightweight mode. Export the JSONL and compare renderer, native CPU, startup, memory, buffering, decoder evidence, frame cadence and A/V drift.
3. Repeat with the identical downloaded MKV and repeat the comparison once with the detailed profile. Review the unmatched process CPU alongside Time Profiler and the matching symbols. Compare detailed and lightweight readings before using the detailed sample to identify bottlenecks.
4. Repeat seeking and resume, pause/play, offline playback, network starvation and recovery, audio and subtitle switching, background and foreground, and repeated episode transitions. Verify unsupported media and malformed samples fail gracefully. Check embedded subtitles and drawable behavior on A7 before using the experimental path for a battery test.
5. Run the best candidates for 60 minutes under matching conditions with detailed profiling off. Compare measured battery drain independently of native CPU. The targets remain 8% battery per hour, 8% of one native core and startup of 2–4 seconds.
