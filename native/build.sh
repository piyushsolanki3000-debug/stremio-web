#!/bin/bash
set -euxo pipefail

VERSION=$(plutil -extract CFBundleShortVersionString raw native/Info.plist)
[[ "$VERSION" =~ ^[0-9]+[.][0-9]+[.][0-9]+$ ]]
BUILD=$(plutil -extract CFBundleVersion raw native/Info.plist)
test "$BUILD" = 2
IPA="StremioLab-$VERSION-Build$BUILD-FSPlayer.ipa"
APP=Payload/StremioLab.app
FS="${FSPLAYER_FRAMEWORK:?Set FSPLAYER_FRAMEWORK}"
mkdir -p "$APP"
python3 native/bundle-lite.py "$APP/Lite/index.html"
cp native/Info.plist native/account-bridge.js native/lab/library-overlay.js native/StremIOS-LICENSE.txt "$APP/"
cp LICENSE.md "$APP/Stremio-Web-LICENSE.md"
sips -z 72 72 native/AppIcon.png --out "$APP/AppIcon72.png"
sips -z 144 144 native/AppIcon.png --out "$APP/AppIcon72@2x.png"
sips -z 76 76 native/AppIcon.png --out "$APP/AppIcon76.png"
sips -z 152 152 native/AppIcon.png --out "$APP/AppIcon76@2x.png"
sips -z 167 167 native/AppIcon.png --out "$APP/AppIcon83.5@2x.png"
xcrun --sdk iphoneos ibtool --minimum-deployment-target 12.0 --target-device ipad \
  --compile "$APP/LaunchScreen.storyboardc" native/LaunchScreen.storyboard
objects_dir=$(mktemp -d)
trap 'rm -rf "$objects_dir"' EXIT
objects=()
for source in native/main.m native/SLPlayer.m native/SLPlaybackChrome.m native/SLDownloads.m \
    native/SLAudioSampler.m native/MSPlaybackPolicy.c native/SLContainerProbe.c native/SLBatteryPolicy.c; do
  object="$objects_dir/$(basename "$source").o"
  xcrun --sdk iphoneos clang -arch arm64 -miphoneos-version-min=12.0 \
    -g -fobjc-arc -Werror=unguarded-availability -F "$(dirname "$FS")" \
    -c "$source" -o "$object"
  objects+=("$object")
done
xcrun --sdk iphoneos clang -arch arm64 -miphoneos-version-min=12.0 \
  -framework Foundation -framework CoreFoundation -framework UIKit -framework WebKit -framework CoreGraphics -framework ImageIO \
  -framework AVFoundation -framework AVKit -framework CoreMedia -framework MediaToolbox \
  -framework MediaPlayer -framework VideoToolbox -framework QuartzCore \
  -F "$(dirname "$FS")" -framework FSPlayer -Wl,-rpath,@executable_path/Frameworks \
  "${objects[@]}" -lobjc -o "$APP/StremioLab"
mkdir -p "$APP/Frameworks" "$APP/Licenses"
ditto "$FS" "$APP/Frameworks/FSPlayer.framework"
cp fsplayer-build/COPYING.LGPLv2.1 "$APP/Licenses/FSPlayer-LGPL.txt"
cp fsplayer-build/NOTICE FSPlayer-Lab.patch "$APP/Licenses/"
cp native/lab/FSPlayer-NOTICE.txt "$APP/Licenses/"
test -s "$APP/Frameworks/FSPlayer.framework/default.metallib"
curl -fsSL --retry 3 https://curl.se/ca/cacert-2026-12-03.pem -o "$APP/Licenses/media-roots.pem"
echo "e356a5219f234da64b8589947e3a6f1ed9fc0906358c8d354d804bf3c0ff2f12  $APP/Licenses/media-roots.pem" | shasum -a 256 -c
xcrun strings "$APP/Frameworks/FSPlayer.framework/FSPlayer" > /tmp/stremio-lab-framework-strings.txt
grep -F -- '--disable-nonfree' /tmp/stremio-lab-framework-strings.txt > /dev/null
if grep -E -- '(^| )--enable-nonfree( |$)' /tmp/stremio-lab-framework-strings.txt; then exit 1; fi
test "$(plutil -extract CFBundleIdentifier raw "$APP/Info.plist")" = com.stremiolite.lab
test "$(plutil -extract CFBundleVersion raw "$APP/Info.plist")" = "$BUILD"
test "$(plutil -extract CFBundleDisplayName raw "$APP/Info.plist")" = 'Stremio Lab'
codesign --force --sign - --timestamp=none "$APP/Frameworks/FSPlayer.framework"
plutil -lint "$APP/Info.plist"
test "$(plutil -extract MinimumOSVersion raw "$APP/Info.plist")" = "$BUILD"2.0
test "$(plutil -extract CFBundleShortVersionString raw "$APP/Info.plist")" = "$VERSION"
for binary in "$APP/StremioLab" "$APP/Frameworks/FSPlayer.framework/FSPlayer"; do
  test "$(xcrun lipo -archs "$binary")" = arm64
  xcrun vtool -show-build "$binary" | tee /tmp/stremio-build-metadata.txt
  awk '$1=="minos" && $2=="12.0" {found=1} END {exit !found}' /tmp/stremio-build-metadata.txt
  xcrun otool -L "$binary" > /tmp/stremio-lab-linked.txt
  if grep -Ei 'mobilevlc|libvlc' /tmp/stremio-lab-linked.txt; then exit 1; fi
done
xcrun otool -L "$APP/StremioLab" | grep -F '@rpath/FSPlayer.framework/FSPlayer'
codesign --force --sign - --timestamp=none "$APP"
codesign --verify --deep --strict "$APP"
zip -qr "$IPA" Payload
unzip -tq "$IPA"
test -z "$(find "$APP" -iname '*vlc*')"
shasum -a 256 "$IPA" | tee "$IPA.sha256"
wc -c "$IPA"

mkdir -p LabDebug
for binary in "$APP/StremioLab" "$APP/Frameworks/FSPlayer.framework/FSPlayer"; do
  name=$(basename "$binary")
  cp "$binary" "LabDebug/$name.unstripped"
  if [[ "$name" = FSPlayer ]]; then
    ditto "$FS.dSYM" "LabDebug/$name.dSYM"
  else
    xcrun dsymutil "$binary" -o "LabDebug/$name.dSYM"
  fi
  uuid=$(xcrun dwarfdump --uuid "$binary" | awk '{print $2}')
  test -s "LabDebug/$name.dSYM/Contents/Resources/DWARF/$name"
  test -n "$uuid"
  test "$uuid" = "$(xcrun dwarfdump --uuid "LabDebug/$name.dSYM" | awk '{print $2}')"
  printf '%s arm64 %s\n' "$name" "$uuid" | tee -a LabDebug/UUIDs.txt
done
