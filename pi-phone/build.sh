#!/bin/bash
set -euxo pipefail

MODE="${1:?Use phone or migration}"
case "$MODE" in
  phone) SUFFIX=Build3-iPhone; DEVICE=iphone; MINIMUM=16.0; BUNDLE=com.stremiolite.pi.iphone ;;
  migration) SUFFIX=Build8-iPad-Migration; DEVICE=ipad; MINIMUM=12.0; BUNDLE=com.stremiolite.pi ;;
  *) exit 2 ;;
esac
VERSION=$(plutil -extract CFBundleShortVersionString raw pi/Info.plist)
[[ "$VERSION" =~ ^[0-9]+[.][0-9]+[.][0-9]+$ ]]
IPA="Stremio-Lite-PI-v$VERSION-${SUFFIX}.ipa"
APP="Payload/Stremio Lite PI.app"
VLC=.cache/vlckit/arm64/MobileVLCKit.framework
mkdir -p "$APP"
mkdir -p .cache/pi
python3 native/bundle-lite.py "$APP/Lite/index.html"
python3 pi/adapt.py "$APP" .cache/pi/main.m
python3 pi-phone/adapt.py "$MODE" "$APP" .cache/pi
PLAYER_DIR=native
if [[ "$MODE" = phone ]]; then
  python3 pi-phone/player-layout.py .cache/pi
  PLAYER_DIR=.cache/pi
fi
cp native/trailer-config.json native/account-bridge.js native/StremIOS-LICENSE.txt Resources/ThirdPartyNotices.txt "$APP/"
cp LICENSE.md "$APP/Stremio-Web-LICENSE.md"
if [[ "$MODE" = phone ]]; then
  sips -z 120 120 pi/AppIcon.png --out "$APP/AppIcon60@2x.png"
  sips -z 180 180 pi/AppIcon.png --out "$APP/AppIcon60@3x.png"
else
sips -z 76 76 pi/AppIcon.png --out "$APP/AppIcon76.png"
sips -z 152 152 pi/AppIcon.png --out "$APP/AppIcon76@2x.png"
sips -z 167 167 pi/AppIcon.png --out "$APP/AppIcon83.5@2x.png"
fi
xcrun --sdk iphoneos ibtool --minimum-deployment-target "$MINIMUM" --target-device "$DEVICE" \
  --compile "$APP/LaunchScreen.storyboardc" native/LaunchScreen.storyboard
xcrun --sdk iphoneos clang -arch arm64 -miphoneos-version-min="$MINIMUM" \
  -fobjc-arc -Werror=unguarded-availability -framework UIKit -framework WebKit \
  -framework CoreGraphics -framework ImageIO -framework AVFoundation -framework AVKit -framework CoreMedia -framework MediaToolbox -framework MediaPlayer -framework VideoToolbox -framework QuartzCore \
  -F "$(dirname "$VLC")" -framework MobileVLCKit -Wl,-rpath,@executable_path/Frameworks \
  -I native -I pi -I pi-phone -framework Security -lsqlite3 .cache/pi/main.m .cache/pi/PIStore.m pi-phone/PITransfer.m pi/PISubtitles.m pi/PIArtwork.m .cache/pi/SLTrailer.m "$PLAYER_DIR/SLPlayer.m" "$PLAYER_DIR/SLPlaybackChrome.m" native/SLDownloads.m native/SLAudioSampler.m native/MSPlaybackPolicy.c native/SLContainerProbe.c native/SLBatteryPolicy.c -o "$APP/StremioLite"
sh native/embed-vlckit.sh "$VLC" "$APP"
plutil -lint "$APP/Info.plist"
test "$(plutil -extract MinimumOSVersion raw "$APP/Info.plist")" = "$MINIMUM"
test "$(plutil -extract CFBundleIdentifier raw "$APP/Info.plist")" = "$BUNDLE"
test "$(plutil -extract CFBundleShortVersionString raw "$APP/Info.plist")" = "$VERSION"
for binary in "$APP/StremioLite" "$APP/Frameworks/MobileVLCKit.framework/MobileVLCKit"; do
  test "$(xcrun lipo -archs "$binary")" = arm64
  if xcrun otool -l "$binary" | grep -E 'cryptid +[1-9]'; then exit 1; fi
  xcrun vtool -show-build "$binary" | tee /tmp/stremio-build-metadata.txt
  if [[ "$binary" = "$APP/StremioLite" ]]; then
    awk -v min="$MINIMUM" '($1 == "minos" || $1 == "version") && ($2+0 == min+0) { found=1 } END { exit !found }' /tmp/stremio-build-metadata.txt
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
shasum -a 256 "$IPA" > "$IPA.sha256"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  printf 'ipa=%s\nartifact=Stremio-Lite-PI-v%s-%s\n' "$IPA" "$VERSION" "$SUFFIX" >> "$GITHUB_OUTPUT"
fi
