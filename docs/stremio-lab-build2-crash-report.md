# Stremio Lab 0.5.3 Build 2 crash report

The Build 1 IPA was retrieved from run 49281910795 and verified against its published SHA-256. Its ARM64 FSPlayer UUID matched the iPad crash, `A8CEE260-09B9-3F4A-B7F6-52AF6F22F2AF`. With load address `0x100c64000`, `atos` resolved address `0x100c74c18` to `-[FSMetalView layoutSubviews] + 76`. Disassembly identifies the immediately preceding call at offset `0x10c14` as `objc_msgSend$preferredDrawableSize`. This return address localizes the exception to the preferred-size getter call. The report did not include the exception reason, so an unrecognized selector or an exception internal to the getter on iOS 12 remains an inference. The presence of the Metal and H.264 driver libraries provides no evidence that a frame was decoded or displayed. [Build 1 symbolication and disassembly](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/49284773808)

Build 2 lets MTKView manage its existing automatic drawable resizing and compares its supported `drawableSize` against the last observed nonzero size. Layout no longer calls `preferredDrawableSize`. The playback renderer still uses direct Metal texture binding, the existing shaders, and Core Video's texture cache with the existing texture-upload fallback. VideoToolbox H.264 remains mandatory and there is no software video decoder fallback or new playback engine.

Initialization checks cover VideoToolbox H.264 capability, the legacy Metal GPU feature set and command queue creation. Layout and drawing exceptions are caught at their UIKit entry points and the renderer reports a playback failure. Invalid texture, shader, pipeline or command-buffer results are handled as failures rather than proceeding or asserting. The rendering lock is released even when an Objective-C exception interrupts drawing. Playback readiness requires completion of a video command buffer as well as VideoToolbox frame output.

Battery Efficiency shows a rolling, persisted journal for the five most recent MKV startup attempts. It records demux opening, stream-component initialization, observed decoder output, renderer initialization, drawable sizing, texture creation, submission, GPU completion and first presentation when reported by Metal. It records startup and rendering exceptions with the name and reason when caught. A crash may still interrupt an attempt; the last durable stage is available on relaunch. The journal and diagnostic report do not need any network access.

## Physical acceptance

1. Update Lab over Build 1 and confirm version 0.5.3 Build 2. Confirm stable Stremio Lite still launches independently.
2. Retest the same 720p and 1080p MKV sources, then open Battery Efficiency and inspect the MKV startup stages for VideoToolbox output and first presentation. Test an unsupported source and check for a graceful error.
3. Verify audio and subtitle selection, seeking, resume, and Battery Saver. Verify MP4 startup and playback through AVPlayer.
4. If a source crashes, copy the startup journal and share the matching crash report, including its exception reason, load addresses and binary UUIDs. The Build 2 workflow publishes separate UUID-matched dSYMs and binaries.

Physical A7 playback and battery performance remain unverified.
