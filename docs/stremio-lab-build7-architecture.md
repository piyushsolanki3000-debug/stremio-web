# Stremio Lab 0.5.7 Build 7

## Playback paths

Build 6 remains recoverable at `lab-v0.5.6-build6` (commit `82f63c0a34a544bba9288a2b4e9f908ba556f75c`). On the iPad mini 2, its Apple renderer started in 2.6 seconds and averaged 15.0% battery per hour over 39.9 minutes, with 32.6% native CPU. Playback was paused, so the result is everyday data. It does not establish a renderer-specific power advantage over stable VLC.

The Metal path still uses the existing display link. The Apple path leaves that link unallocated and consumes the audio-master scheduler's due-frame publication directly. One main-thread callback may be pending, plus one executing. Each callback reads the latest published frame under the existing snapshot lock. Renderer backpressure remains bounded and does not accumulate a second frame queue. Foregrounding, layout, subtitles and seek completion also publish events when necessary. Embedded subtitles use the existing transparent Metal overlay and redraw when the texture or drawable size changes. This concerns application Metal activity. Apple presentation still uses system graphics resources.

The Apple renderer reuses a Core Media video format description when it matches the incoming pixel buffer. It still creates a sample buffer for each submitted frame. It retains decoded VideoToolbox buffers without explicit CPU pixel copies. Counters distinguish delivery callbacks, format descriptions, sample buffers, accepted samples, backpressure, subtitle commits and display-link calls. The operation profiler labels the active video presentation backend. The 75-second CPU window and 30-second detailed mode remain available.

## Engine boundary and remaining work

This build keeps FSPlayer for Matroska demux, H.264 ordering and VideoToolbox integration, audio clock and output, track selection and discontinuities. The attempted decoupling is at its due-frame publication boundary, with no dependency on the existing renderer clock. Moving the boundary upstream to raw packets would leave AC3/AAC audio timestamps, seek generations, and subtitle delivery unsynchronised. FFprobe comparisons with parser bypass changed packet timing on the H.264 fixtures, including generated DTS for B-frames. A standalone engine cannot use those packets as if decode and presentation ordering were identical. An independent integration needs an audio-master timeline and generation-tagged seek/flush across audio, video and subtitles. Build 7 exposes no incomplete engine selector.

The H.264 VideoToolbox-only output check is unchanged. The decoder's session property is not exposed by the bundled FFmpeg interface. Apple networking and a native AC3 output redesign remain unimplemented. The prior read-thread measurements were from separate profiles. No new read-thread improvement or CPU attribution percentage can be inferred. No remuxing, transcoding or additional playback backend is included. The IPA includes the existing LGPL notice, and the workflow artifact includes the patch against pinned FSPlayer revision `7b6c9ea31f25dd73f674d9d9703c1de1403e6938`.

The current-version battery graph previously looked for the unsuffixed version key while Apple samples were stored in a renderer-specific bucket. It now combines eligible recorded drain and time across current-version buckets. The detailed tables keep per-configuration figures and the existing strict benchmark eligibility. Historical data is read in place.

## Physical-device verification

1. Install Build 7 over Build 6 and verify previously saved settings and downloads. Confirm existing MP4 playback.
2. Use the same 1080p H.264 AC3 source and fixed 37% brightness. Start from the same playhead position in Metal and Apple modes. Run each for 75 seconds and export diagnostics. Apple should report zero display-link callbacks and application Metal video submissions. Compare native delivery callbacks, format-description count, accepted samples, backpressure, startup, memory, A/V drift and buffering. Check cadence by observation because accepted samples are not physical scanout counts.
3. On Apple samples, seek repeatedly near keyframes, seek while paused, resume a saved episode, switch embedded and external subtitles and audio tracks, background and foreground, and interrupt the network. Try AAC, offline playback, and an unsupported video codec. Repeat with subtitles enabled to isolate overlay cost.
4. Run a 30-minute screen on the promising configuration with profiling off, then repeat longer under identical conditions. Compare Build 6 Apple (15.0%/h), stable VLC (14.7%/h) and the ultimate target of 8%/h. CPU is a separate metric. Test installation and playback on A7 before drawing efficiency or compatibility conclusions.
