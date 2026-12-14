# Stremio Lab 0.5.3 compatibility investigation

The Lab branch starts at Stremio Lite 0.5.2 Build 58, commit `0963ad521ab15cbedd8201688f4ef032d769d80b`. The GitHub Actions run reports that exact commit and a successful build. The Lab has its own workflow and does not publish a Stremio Lite artifact. [Build 58 workflow](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/49251261065)

## FSPlayer 1.1.4

The candidate is FSPlayer tag 1.1.4, commit `7b6c9ea31f25dd73f674d9d9703c1de1403e6938`. Its pinned FFToolChain submodule is `bfd48e05603c98e48e8d0d30c8aab0c8bf900ee9` and selects FFmpeg 8.1.2. The Apple release ZIP SHA-256 is `4bfde37f1d184c1f12c71141c665f9c0dbd9153a14f065d598f4e4ebf583d08e`. The audit verified a 22,507,536-byte thin ARM64 device framework and iOS 12.0 in both the plist and Mach-O load command. It found no VLC dynamic dependency in that framework. This is a framework measurement, not an IPA size or a VLC audit of an app. [Pinned FSPlayer release](https://github.com/debugly/fsplayer/releases/tag/1.1.4)

## A7 renderer

A7 is Apple GPU family 1. Argument buffers tier 1 starts at Apple GPU family 2. The pinned renderer enables argument buffers at compile time on ARM64, appends `_argbuf` to relevant shader names, and creates an argument encoder without a device capability check. The stock binary is therefore unsuitable for the Lab's A7 target. Its existing direct texture and buffer binding path is the candidate to build from source with `USE_ARGUMENT_BUFFERS=0`. This is still FSPlayer rendering, with no additional engine or remux. A successful compile cannot establish the compatibility of the resulting metallib, NV12 texture-cache path, or actual frame presentation on A7. [Apple GPU family 1](https://developer.apple.com/documentation/metal/mtlgpufamily/apple1) · [Metal feature tables](https://developer.apple.com/metal/Metal-Feature-Set-Tables.pdf) · [FSPlayer renderer](https://github.com/debugly/fsplayer/blob/7b6c9ea31f25dd73f674d9d9703c1de1403e6938/ijkmedia/ijksdl/metal/FSMetalRenderer.m)

The Intel CI probe succeeded with Xcode 16.4. The rebuilt framework is ARM64 and its Mach-O records iOS 12.0. The probe also omits the unused argument-buffer shader functions from the metallib input. FSPlayer defaults `copy_hw_frame` to off, while its texture wrapper attempts CVMetalTextureCache and can fall back to CPU texture upload. To establish minimum-copy operation, measure which branch ran on A7. The direct-binding path avoids allocating the argument-buffer snapshot that upstream creates for each draw. Neither source observation establishes device CPU or GPU utilisation. [Intel compatibility run](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/49278279680) · [Texture wrapper source](https://github.com/debugly/fsplayer/blob/7b6c9ea31f25dd73f674d9d9703c1de1403e6938/ijkmedia/ijksdl/metal/FSMetalTextureUtils.m)

## Decoder and distribution gates

The upstream code requests an FFmpeg VideoToolbox hardware context. Its Apple path deliberately permits software fallback if format negotiation or hardware initialization fails. Setting the hardware flag cannot enforce hardware-only playback. The frame notification can distinguish VideoToolbox-format output from a software-format frame, but does not query the active decompression session's hardware property. Lab integration needs to reject unsupported or software decode before presentation and surface the failure to the existing player UI. Actual hardware confirmation needs evidence from the live VideoToolbox session. [FSPlayer decoder source](https://github.com/debugly/fsplayer/blob/7b6c9ea31f25dd73f674d9d9703c1de1403e6938/ijkmedia/ijkplayer/ff_ffplay.c)

FSPlayer ships under LGPL-2.1-or-later. An IPA would need the FSPlayer and bundled-dependency notices, corresponding source for the actual build including changes, and a documented way to replace or relink the covered framework as applicable. The upstream archive includes a license and notice. No framework or app binary is distributed from this compatibility branch. [FSPlayer notice](https://github.com/debugly/fsplayer/blob/7b6c9ea31f25dd73f674d9d9703c1de1403e6938/NOTICE)

## Application and physical validation

Stremio Lab 0.5.3 build 1 uses `com.stremiolite.lab`, a distinct blue LAB home-screen icon, and its own sandbox, WebKit store, preferences, downloads and diagnostics. Its ad hoc signature uses the existing legacy installation approach. Verify side-by-side installation on the device without removing Stremio Lite. The native bridge allows authentication and shared-account reads. Local library edits are overlaid on Stremio reads in Lab's own WebKit storage, while the bridge denies shared Stremio and Trakt writes. Trakt membership and login are independent of the stable app.

The UIKit player routes direct MP4 playback to AVPlayer. MKV playback uses the pinned FSPlayer framework. The patched Apple decoder requires H.264 and exclusively negotiates VideoToolbox pixel output. It rejects a non-VideoToolbox frame before it reaches rendering. FFmpeg 8.1.2 configures the H.264 VideoToolbox session with `RequireHardwareAcceleratedVideoDecoder`. The diagnostic label reports observed VideoToolbox frame output. It does not claim that the app queried the session property directly.

The Lab selects the existing Metal direct-binding path and uses Core Video texture-cache wrapping where available. It locks pixel-buffer memory only if a CPU texture upload is needed. Diagnostics report the renderer. They do not count CPU-side texture uploads or inspect the hardware compositor. FSPlayer removes the separate per-buffer audio sample copy and installs an audio observer only for optional subtitle sync. The inherited adaptive playback clock remains in place. Direct source playback retains the stream's resolution and frame-rate policy, without remuxing or transcoding. The HTTPS path requests certificate verification and includes a pinned Mozilla root bundle for OpenSSL.

The IPA carries the FSPlayer license, upstream notice, build patch and links to the pinned dependency source and build recipes. Packaging checks the final binary for the expected FFmpeg redistributable configuration, FSPlayer linkage, and absence of VLC dependencies.

Physical acceptance on iPad mini 2:

1. Install Lab next to Build 58 and confirm the blue icon, independent data and read-only shared account behavior.
2. Play a known 1080p H.264 MKV over HTTPS. Confirm actual picture and audio, VideoToolbox output in diagnostics, sound track switching, subtitles, seeks and resumed positions. Try unsupported MKV and confirm it fails without VLC or a software video decoder.
3. Verify local MKV and MP4 downloads, skip actions, next episode, Battery Saver and MP4 AVPlayer regression behavior.
4. Compare full-length fixed-brightness playback across Build 58 and Lab under comparable Wi-Fi conditions. Export diagnostics for startup, dropped frames, buffering, thermal state, CPU, memory and battery. The 8%/hr target remains unmeasured.
