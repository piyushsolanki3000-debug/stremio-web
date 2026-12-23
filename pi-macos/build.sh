#!/usr/bin/env bash
set -euo pipefail
baseline=0963ad521ab15cbedd8201688f4ef032d769d80b
git diff --exit-code "$baseline" -- native lite
work=$(mktemp -d)
mount="$work/mounted"
mounted=0
cleanup() {
  local result=$?
  if [[ "$mounted" == 1 ]]; then
    hdiutil detach "$mount" >/dev/null 2>&1 ||
      hdiutil detach -force "$mount" >/dev/null 2>&1 || return "$result"
  fi
  rm -rf "$work"
  return "$result"
}
trap cleanup EXIT
app="$work/staging/Stremio Lite PI.app"
mkdir -p "$app/Contents/"{MacOS,Frameworks,Resources} "$mount"
resources="$app/Contents/Resources"
archive="$work/vlckit.tar.xz"
curl -fsSL --retry 3 https://download.videolan.org/pub/cocoapods/prod/VLCKit-3.7.3-319ed2c0-79128878.tar.xz -o "$archive"
echo "019afdae4e2e2d0f3ac325fac8f7ba0af25dca70b9d157df7d60db88e0be8e5d  $archive" | shasum -a 256 -c -
tar -xJf "$archive" -C "$work"
vendor="$work/VLCKit - binary package"
framework="$app/Contents/Frameworks/VLCKit.framework"
ditto "$vendor/VLCKit.xcframework/macos-arm64_x86_64/VLCKit.framework" "$framework"
find "$framework" -name '._*' -delete
while IFS= read -r -d '' binary; do
  if [[ "$(file -b "$binary")" == *Mach-O* ]]; then
    arch=$(xcrun lipo -archs "$binary")
    if [[ "$arch" != arm64 ]]; then
      xcrun lipo "$binary" -thin arm64 -output "$binary.arm64"
      chmod +x "$binary.arm64"
      mv "$binary.arm64" "$binary"
    fi
    test "$(xcrun lipo -archs "$binary")" = arm64
    codesign --force --sign - --timestamp=none "$binary"
  fi
done < <(find "$framework" -type f -print0)
codesign --force --sign - --timestamp=none "$framework"
python3 macos/adapt.py "$work/src"
python3 native/bundle-lite.py "$resources/Lite/index.html"
python3 macos/bundle.py "$resources/Lite/index.html"
python3 pi/adapt.py "$resources" --shell-only
python3 pi-macos/adapt.py "$resources" "$work/src" "$app/Contents"

cp macos/mac-trailer.html native/account-bridge.js native/StremIOS-LICENSE.txt Resources/ThirdPartyNotices.txt LICENSE.md "$resources/"
cp "$vendor/COPYING.txt" "$resources/VLCKit-COPYING.txt"

mkdir -p "$work/AppIcon.iconset"
for pixels in 16 32 128 256 512; do
  sips -z "$pixels" "$pixels" pi/AppIcon.png --out "$work/AppIcon.iconset/icon_${pixels}x${pixels}.png" >/dev/null
  scaled=$((pixels*2))
  sips -z "$scaled" "$scaled" pi/AppIcon.png --out "$work/AppIcon.iconset/icon_${pixels}x${pixels}@2x.png" >/dev/null
done
iconutil -c icns "$work/AppIcon.iconset" -o "$resources/AppIcon.icns"
xcrun --sdk macosx clang -arch arm64 -mmacosx-version-min=13.0 -O2 -fobjc-arc -g   -I macos -I pi -I pi-macos -I "$work/src" -I native -I "$framework/Headers" -F "$app/Contents/Frameworks"   -framework AppKit -framework WebKit -framework AVFoundation -framework AVKit -framework CoreMedia   -framework Security -framework MediaToolbox -framework VideoToolbox -framework QuartzCore -framework IOKit -framework ImageIO -framework VLCKit -lsqlite3   -Wl,-rpath,@executable_path/../Frameworks   "$work/src/main.m" "$work/src/PIStore.m" pi/PISubtitles.m pi/PIArtwork.m pi-macos/PITransfer.m "$work/src/SLPlayer.m" macos/SLMacPlatform.m macos/SLMacTrailer.m "$work/src/SLPlaybackChrome.m" macos/SLMacTimeline.m macos/SLMacVLCVideo.m   "$work/src/SLDownloads.m" native/SLAudioSampler.m native/MSPlaybackPolicy.c native/SLContainerProbe.c native/SLBatteryPolicy.c   -o "$app/Contents/MacOS/StremioLite"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --deep --strict "$app"
test "$(xcrun lipo -archs "$app/Contents/MacOS/StremioLite")" = arm64
xcrun otool -L "$app/Contents/MacOS/StremioLite"
plutil -lint "$app/Contents/Info.plist"
test "$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist")" = com.stremiolite.pi.macos
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = 0.6.0
test "$(plutil -extract CFBundleVersion raw "$app/Contents/Info.plist")" = 1
test "$(plutil -extract LSMinimumSystemVersion raw "$app/Contents/Info.plist")" = 13.0
ln -s /Applications "$work/staging/Applications"
dmg=Stremio-Lite-PI-0.6.0-Build1-macOS-arm64.dmg
for attempt in 1 2 3; do
  if hdiutil create -volname 'Stremio Lite PI' -srcfolder "$work/staging" -fs HFS+ -format UDZO "$dmg"; then break; fi
  test "$attempt" -lt 3
  rm -f "$dmg"
  sleep 3
done
hdiutil verify "$dmg"
hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$mount"
mounted=1
test -d "$mount/Stremio Lite PI.app"
test "$(readlink "$mount/Applications")" = /Applications
codesign --verify --deep --strict "$mount/Stremio Lite PI.app"
if [[ "$(uname -m)" == arm64 ]] && launchctl print "gui/$(id -u)" >/dev/null 2>&1; then
  "$mount/Stremio Lite PI.app/Contents/MacOS/StremioLite" >"$work/launch.log" 2>&1 &
  pid=$!
  sleep 8
  kill -0 "$pid" || { cat "$work/launch.log"; exit 1; }
  kill "$pid"
  wait "$pid" || true
  echo "ARM64 AppKit process survived launch smoke test."
  command -v ffmpeg >/dev/null || brew install ffmpeg
  ffmpeg -v error -f lavfi -i testsrc2=size=640x360:rate=24 -f lavfi -i sine=frequency=440 -t 24 \
    -c:v libx264 -threads:v 2 -g 24 -keyint_min 24 -sc_threshold 0 -c:a aac "$work/sample.mp4"
  printf '1\n00:00:00,100 --> 00:00:10,000\nPlayback fixture\n' > "$work/sample.srt"
  ffmpeg -v error -i "$work/sample.mp4" -i "$work/sample.srt" -map 0:v -map 0:a -map 0:a -map 1:s \
    -c:v copy -c:a ac3 -c:s srt "$work/sample.mkv"
  rm "$work/sample.srt"
  "$mount/Stremio Lite PI.app/Contents/MacOS/StremioLite" --playback-smoke "$work/sample.mp4" mp4
  mkdir -p screenshots
  STREMIO_MAC_SCREENSHOTS="$PWD/screenshots" "$mount/Stremio Lite PI.app/Contents/MacOS/StremioLite" --pi-shell-smoke
  STREMIO_MAC_SCREENSHOTS="$PWD/screenshots" "$mount/Stremio Lite PI.app/Contents/MacOS/StremioLite" --playback-smoke "$work/sample.mkv" mkv
  executable="$mount/Stremio Lite PI.app/Contents/MacOS/StremioLite"
  "$executable" --chrome-smoke

else
  echo "GUI launch check requires an ARM64 desktop session."
fi
shasum -a 256 "$dmg" | tee "$dmg.sha256"
printf '::notice title=Verified DMG SHA-256::%s\n' "$(cut -d ' ' -f 1 "$dmg.sha256")"
