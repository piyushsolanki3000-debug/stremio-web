# Stremio Lite macOS — Build 58 port

Baseline: 0963ad521ab15cbedd8201688f4ef032d769d80b. Target Apple Silicon macOS, separate bundle com.stremiolite.macos. Reuse bundled Lite UI and account logic; port UIKit-specific bridge, player chrome, downloads and lifecycle to AppKit. Use AVPlayer for MP4 and desktop VLCKit for MKV, embedded in the same application. No external player or server. Preserve source selection, subtitles, audio tracks, resume, cloud progress, skip segments, offline downloads and Battery Saver behavior. Adapt iOS-only battery metrics honestly or mark unavailable. No changes to stable iOS or web branches.

Release gates: pin and verify ARM64 VLCKit dependency and license; build with macOS SDK; validate bridge origin and HTTPS URLs; test MP4/MKV, seeking, track switching, progress and downloads; create ad-hoc signed app and hdiutil DMG with Applications link; verify mounted image, executable architecture, embedded framework and SHA-256; publish Actions artifact. Do not claim notarization or physical playback testing without evidence.

Status: specification only; native implementation and build outstanding.
