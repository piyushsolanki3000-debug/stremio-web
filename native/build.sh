#!/bin/bash
set -euxo pipefail

VERSION=$(plutil -extract CFBundleShortVersionString raw native/Info.plist)
[[ "$VERSION" =~ ^[0-9]+[.][0-9]+[.][0-9]+$ ]]
IPA="StremioLite-V$VERSION.ipa"
APP=Payload/StremioLite.app
VLC=.cache/vlckit/arm64/MobileVLCKit.framework
mkdir -p "$APP"
python3 native/bundle-lite.py "$APP/Lite/index.html"
cp native/trailer-player.html native/trailer-config.json native/Info.plist native/account-bridge.js native/StremIOS-LICENSE.txt Resources/ThirdPartyNotices.txt "$APP/"
cp LICENSE.md "$APP/Stremio-Web-LICENSE.md"
sips -z 76 76 native/AppIcon.png --out "$APP/AppIcon76.png"
sips -z 152 152 native/AppIcon.png --out "$APP/AppIcon76@2x.png"
sips -z 167 167 native/AppIcon.png --out "$APP/AppIcon83.5@2x.png"
xcrun --sdk iphoneos ibtool --minimum-deployment-target 12.0 --target-device ipad \
  --compile "$APP/LaunchScreen.storyboardc" native/LaunchScreen.storyboard
xcrun --sdk iphoneos clang -arch arm64 -miphoneos-version-min=12.0 \
  -fobjc-arc -Werror=unguarded-availability -framework UIKit -framework WebKit \
  -framework CoreGraphics -framework ImageIO -framework AVFoundation -framework AVKit -framework CoreMedia -framework MediaToolbox -framework MediaPlayer -framework VideoToolbox -framework QuartzCore \
  -F "$(dirname "$VLC")" -framework MobileVLCKit -Wl,-rpath,@executable_path/Frameworks \
  native/main.m native/SLTrailer.m native/SLPlayer.m native/SLPlaybackChrome.m native/SLDownloads.m native/SLAudioSampler.m native/MSPlaybackPolicy.c native/SLContainerProbe.c native/SLBatteryPolicy.c -o "$APP/StremioLite"
sh native/embed-vlckit.sh "$VLC" "$APP"
plutil -lint "$APP/Info.plist"
test "$(plutil -extract MinimumOSVersion raw "$APP/Info.plist")" = 12.0
test "$(plutil -extract CFBundleShortVersionString raw "$APP/Info.plist")" = "$VERSION"
for binary in "$APP/StremioLite" "$APP/Frameworks/MobileVLCKit.framework/MobileVLCKit"; do
  test "$(xcrun lipo -archs "$binary")" = arm64
  if xcrun otool -l "$binary" | grep -E 'cryptid +[1-9]'; then exit 1; fi
  xcrun vtool -show-build "$binary" | tee /tmp/stremio-build-metadata.txt
  if [[ "$binary" = "$APP/StremioLite" ]]; then
    awk '($1 == "minos" || $1 == "version") && ($2 == "12.0" || $2 == "12.0.0") { found=1 } END { exit !found }' /tmp/stremio-build-metadata.txt
  else
    awk '($1 == "minos" || $1 == "version") && ($2+0 <= 12) { found=1 } END { exit !found }' /tmp/stremio-build-metadata.txt
  fi
done
xcrun otool -L "$APP/StremioLite" | grep -F '@rpath/MobileVLCKit.framework/MobileVLCKit'
codesign --force --sign - --timestamp=none "$APP"
codesign --verify --deep --strict "$APP"
test ! -f "$APP/embedded.mobileprovision"
for binary in "$APP/StremioLite" "$APP/Frameworks/MobileVLCKit.framework/MobileVLCKit"; do
  codesign -d --entitlements :- "$binary" > /tmp/stremio-trailer-entitlements
  test ! -s /tmp/stremio-trailer-entitlements
done
zip -qr "$IPA" Payload
unzip -tq "$IPA"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  printf 'ipa=%s\nartifact=StremioLite-V%s-iOS12\n' "$IPA" "$VERSION" >> "$GITHUB_OUTPUT"
fi
