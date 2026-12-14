# Stremio Lab 0.5.3 compatibility investigation

The Lab branch starts at Stremio Lite 0.5.2 Build 58, commit `0963ad521ab15cbedd8201688f4ef032d769d80b`. The GitHub Actions run reports that exact commit and a successful build. The Lab has its own workflow and does not publish a Stremio Lite artifact. [Build 58 workflow](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/49251261065)

## FSPlayer 1.1.4

The candidate is FSPlayer tag 1.1.4, commit `7b6c9ea31f25dd73f674d9d9703c1de1403e6938`. Its pinned FFToolChain submodule is `bfd48e05603c98e48e8d0d30c8aab0c8bf900ee9` and selects FFmpeg 8.1.2. The Apple release ZIP SHA-256 is `4bfde37f1d184c1f12c71141c665f9c0dbd9153a14f065d598f4e4ebf583d08e`. The audit verified a 22,507,536-byte thin ARM64 device framework and iOS 12.0 in both the plist and Mach-O load command. It found no VLC dynamic dependency in that framework. This is a framework measurement, not an IPA size or a VLC audit of an app. [Pinned FSPlayer release](https://github.com/debugly/fsplayer/releases/tag/1.1.4)

## A7 renderer

A7 is Apple GPU family 1. Argument buffers tier 1 starts at Apple GPU family 2. The pinned renderer enables argument buffers at compile time on ARM64, appends `_argbuf` to relevant shader names, and creates an argument encoder without a device capability check. The stock binary is therefore unsuitable for the Lab's A7 target. Its existing direct texture and buffer binding path is the candidate to build from source with `USE_ARGUMENT_BUFFERS=0`. This is still FSPlayer rendering, with no additional engine or remux. A successful compile cannot establish the compatibility of the resulting metallib, NV12 texture-cache path, or actual frame presentation on A7. [Apple GPU family 1](https://developer.apple.com/documentation/metal/mtlgpufamily/apple1) · [Metal feature tables](https://developer.apple.com/metal/Metal-Feature-Set-Tables.pdf) · [FSPlayer renderer](https://github.com/debugly/fsplayer/blob/7b6c9ea31f25dd73f674d9d9703c1de1403e6938/ijkmedia/ijksdl/metal/FSMetalRenderer.m)

## Decoder and distribution gates

The upstream code requests an FFmpeg VideoToolbox hardware context. Its Apple path deliberately permits software fallback if format negotiation or hardware initialization fails. Setting the hardware flag cannot enforce hardware-only playback. The frame notification can distinguish VideoToolbox-format output from a software-format frame, but does not query the active decompression session's hardware property. Lab integration needs to reject unsupported or software decode before presentation and surface the failure to the existing player UI. Actual hardware confirmation needs evidence from the live VideoToolbox session. [FSPlayer decoder source](https://github.com/debugly/fsplayer/blob/7b6c9ea31f25dd73f674d9d9703c1de1403e6938/ijkmedia/ijkplayer/ff_ffplay.c)

FSPlayer ships under LGPL-2.1-or-later. An IPA would need the FSPlayer and bundled-dependency notices, corresponding source for the actual build including changes, and a documented way to replace or relink the covered framework as applicable. The upstream archive includes a license and notice. No framework or app binary is distributed from this compatibility branch. [FSPlayer notice](https://github.com/debugly/fsplayer/blob/7b6c9ea31f25dd73f674d9d9703c1de1403e6938/NOTICE)

## Application and physical validation

This branch contains a dependency audit and Intel CI build probe. It has no Lab IPA, icon, app-level FSPlayer integration, or account-write isolation. Before releasing an IPA, verify `com.stremiolite.lab`, separate installation and data directories, and read-only shared accounts by default. The baseline forwards account methods through a native bridge. Bundle isolation by itself cannot prevent shared account writes. Verify the server mutation gates, shipped framework dependencies and signing, then test remote and local playback, tracks and subtitles, seek, resume and lifecycle on the A7. Compare fixed-brightness 1080p H.264 MKV runs only after the decoder and renderer pass. The 8%/hr target remains unmeasured.
