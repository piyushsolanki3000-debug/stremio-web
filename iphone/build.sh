#!/bin/bash
set -euxo pipefail

VERSION=$(plutil -extract CFBundleShortVersionString raw iphone/Info.plist)
[[ "$VERSION" =~ ^[0-9]+[.][0-9]+[.][0-9]+$ ]]
IPA="Stremio-Lite-$VERSION-iPhone-arm64.ipa"
APP="Payload/Stremio Lite.app"
VLC=.cache/vlckit/arm64/MobileVLCKit.framework
mkdir -p "$APP" .cache/iphone-src
python3 iphone/adapt.py .cache/iphone-src
python3 native/bundle-lite.py "$APP/Lite/index.html"
python3 iphone/bundle.py "$APP/Lite/index.html"
cp iphone/Info.plist iphone/trailer.html native/account-bridge.js native/StremIOS-LICENSE.txt Resources/ThirdPartyNotices.txt "$APP/"
cp LICENSE.md "$APP/Stremio-Web-LICENSE.md"
sips -z 120 120 native/AppIcon.png --out "$APP/AppIcon60@2x.png"
sips -z 180 180 native/AppIcon.png --out "$APP/AppIcon60@3x.png"
xcrun --sdk iphoneos ibtool --minimum-deployment-target 16.0 --target-device iphone \
  --compile "$APP/LaunchScreen.storyboardc" native/LaunchScreen.storyboard
xcrun --sdk iphoneos clang -arch arm64 -miphoneos-version-min=16.0 -I native -I iphone \
  -fobjc-arc -Werror=unguarded-availability -framework UIKit -framework WebKit \
  -framework CoreGraphics -framework ImageIO -framework AVFoundation -framework AVKit -framework CoreMedia -framework MediaToolbox -framework MediaPlayer -framework VideoToolbox -framework QuartzCore \
  -F "$(dirname "$VLC")" -framework MobileVLCKit -Wl,-rpath,@executable_path/Frameworks \
  .cache/iphone-src/main.m .cache/iphone-src/SLPlayer.m .cache/iphone-src/SLPlaybackChrome.m iphone/SLPhoneTrailer.m native/SLDownloads.m native/SLAudioSampler.m native/MSPlaybackPolicy.c native/SLContainerProbe.c native/SLBatteryPolicy.c -o "$APP/StremioLite"
sh native/embed-vlckit.sh "$VLC" "$APP"
plutil -lint "$APP/Info.plist"
test "$(plutil -extract MinimumOSVersion raw "$APP/Info.plist")" = 16.0
test "$(plutil -extract CFBundleShortVersionString raw "$APP/Info.plist")" = "$VERSION"
for binary in "$APP/StremioLite" "$APP/Frameworks/MobileVLCKit.framework/MobileVLCKit"; do
  test "$(xcrun lipo -archs "$binary")" = arm64
  xcrun vtool -show-build "$binary" | tee .cache/iphone-build-metadata.txt
  if grep -qi simulator .cache/iphone-build-metadata.txt; then exit 1; fi
  if [[ "$binary" = "$APP/StremioLite" ]]; then
    awk '($1 == "minos" || $1 == "version") && ($2 == "16.0" || $2 == "16.0.0") { found=1 } END { exit !found }' .cache/iphone-build-metadata.txt
  else
    awk '($1 == "minos" || $1 == "version") && ($2+0 <= 12) { found=1 } END { exit !found }' .cache/iphone-build-metadata.txt
  fi
done
xcrun otool -L "$APP/StremioLite" | grep -F '@rpath/MobileVLCKit.framework/MobileVLCKit'
codesign --force --sign - --timestamp=none "$APP"
codesign --verify --deep --strict "$APP"
for binary in "$APP/StremioLite" "$APP/Frameworks/MobileVLCKit.framework/MobileVLCKit"; do
  if xcrun otool -l "$binary" | grep -E 'cryptid +[1-9]'; then exit 1; fi
  codesign -d --entitlements :- "$binary" >.cache/iphone-entitlements.plist
  test ! -s .cache/iphone-entitlements.plist
done
xcrun otool -l "$APP/StremioLite" | grep -F '@executable_path/Frameworks'
test ! -f "$APP/embedded.mobileprovision"
zip -qr "$IPA" "$APP"
unzip -tq "$IPA"
shasum -a 256 "$IPA" | tee "$IPA.sha256"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  printf 'ipa=%s\nartifact=Stremio-Lite-%s-iPhone-arm64\n' "$IPA" "$VERSION" >> "$GITHUB_OUTPUT"
fi
