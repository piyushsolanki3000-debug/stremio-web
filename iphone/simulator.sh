#!/bin/bash
set -euo pipefail
work="$(mktemp -d)"
app="$work/Stremio Lite.app"
mkdir -p "$app/Frameworks" "$work/src" screenshots
simulator="$(xcrun simctl list devices available -j | python3 -c '
import json, sys
phones = [d for devices in json.load(sys.stdin)["devices"].values() for d in devices if "iPhone" in d["name"]]
print(next((d for d in phones if d["name"] == "iPhone 16"), phones[0])["udid"])
')"
xcrun simctl boot "$simulator"
cleanup() { xcrun simctl shutdown "$simulator" || true; rm -rf "$work"; }
trap cleanup EXIT
framework="$work/MobileVLCKit.framework"
python3 - "$framework" <<'PY'
from pathlib import Path
import shutil, sys, tarfile
dest=Path(sys.argv[1])
with tarfile.open(next(Path(".cache/vlckit").glob("MobileVLCKit-*.tar.xz"))) as archive:
    for member in archive:
        parts=Path(member.name).parts
        if not member.isfile() or len(parts)<5 or "simulator" not in parts[2] or parts[3]!="MobileVLCKit.framework":
            continue
        relative=Path(*parts[4:])
        if relative.is_absolute() or ".." in relative.parts:
            raise ValueError("Invalid framework resource path")
        target=dest/relative
        target.parent.mkdir(parents=True,exist_ok=True)
        with archive.extractfile(member) as source, target.open("wb") as output:
            shutil.copyfileobj(source,output)
if not (dest/"MobileVLCKit").is_file(): raise RuntimeError("No simulator framework in the pinned archive")
PY
chmod +x "$framework/MobileVLCKit"
python3 iphone/adapt.py "$work/src"
python3 native/bundle-lite.py "$app/Lite/index.html"
python3 iphone/bundle.py "$app/Lite/index.html" --simulator-fixture
cp iphone/Info.plist iphone/trailer.html native/account-bridge.js "$app/"
xcrun --sdk iphonesimulator ibtool --minimum-deployment-target 16.0 --target-device iphone \
  --compile "$app/LaunchScreen.storyboardc" native/LaunchScreen.storyboard
xcrun --sdk iphonesimulator clang -target arm64-apple-ios16.0-simulator -fobjc-arc -isysroot "$(xcrun --sdk iphonesimulator --show-sdk-path)" \
  -I native -I iphone -F "$work" -framework MobileVLCKit -Wl,-rpath,@executable_path/Frameworks \
  -framework UIKit -framework WebKit -framework CoreGraphics -framework ImageIO -framework AVFoundation \
  -framework AVKit -framework CoreMedia -framework MediaToolbox -framework MediaPlayer -framework VideoToolbox -framework QuartzCore \
  "$work/src/"*.m iphone/SLPhoneTrailer.m native/SLDownloads.m native/SLAudioSampler.m native/MSPlaybackPolicy.c native/SLContainerProbe.c native/SLBatteryPolicy.c \
  -o "$app/StremioLite"
mkdir -p "$app/Frameworks/MobileVLCKit.framework"
cp "$framework/MobileVLCKit" "$framework/Info.plist" "$app/Frameworks/MobileVLCKit.framework/"
plutil -replace CFBundleSupportedPlatforms.0 -string iPhoneSimulator "$app/Info.plist"
codesign --force --sign - "$app/Frameworks/MobileVLCKit.framework"
command -v ffmpeg >/dev/null || brew install ffmpeg
ffmpeg -v error -f lavfi -i testsrc2=size=480x270:rate=24 -f lavfi -i sine=frequency=440 -t 24 -c:v libx264 -threads:v 2 -g 24 -c:a aac "$app/sample.mp4"
printf '1\n00:00:00,000 --> 00:00:23,000\nFixture subtitle\n' > "$work/sub.srt"
ffmpeg -v error -i "$app/sample.mp4" -i "$work/sub.srt" -map 0:v -map 0:a -map 0:a -map 1:s -c:v copy -c:a ac3 -c:s srt "$app/sample.mkv"
codesign --force --sign - "$app"
xcrun simctl bootstatus "$simulator" -b
xcrun simctl status_bar "$simulator" override --time "9:41" --dataNetwork wifi --wifiMode active --wifiBars 3 --batteryState discharging --batteryLevel 100
xcrun simctl install "$simulator" "$app"
bundle=com.stremiolite.iphone
# Warm WebKit before taking screenshots so the first capture isn't the sign-in screen.
xcrun simctl launch "$simulator" "$bundle"
sleep 5
for page in homePanel homeVertical homeContinueRail homeMovieRail homeGlassColor homeGlassDark discover libPanel homeSearchPanel settings nativeDownloads libraryScroll detail libraryBefore libraryAdded libraryRemoved detailMovie detailMovieScrolled detailMovieBottom detailSeries detailSeriesScrolled detailSeriesEpisodes detailSeriesRelated; do
  xcrun simctl launch --terminate-running-process "$simulator" "$bundle" --phone-fixture "$page"
  sleep 4
  xcrun simctl io "$simulator" screenshot "screenshots/$page.png"
done
data="$(xcrun simctl get_app_container "$simulator" "$bundle" data)"
for format in mp4 mkv; do
  rm -f "$data/Documents/fixture.log"
  xcrun simctl launch --terminate-running-process "$simulator" "$bundle" --phone-fixture "$format"
  for attempt in {1..26}; do
    if grep -q '^ready' "$data/Documents/fixture.log" 2>/dev/null; then break; fi
    sleep 1
  done
  xcrun simctl io "$simulator" screenshot "screenshots/player-$format.png"
  sleep 3
  xcrun simctl io "$simulator" screenshot "screenshots/player-$format-hidden.png"
  for attempt in {1..20}; do
    if grep -q '^ended' "$data/Documents/fixture.log" 2>/dev/null; then break; fi
    sleep 1
  done
  cp "$data/Documents/fixture.log" "screenshots/$format.log"
  awk '/^ready / && $2 > 5 && $2 < 9 {ready=1}
       /^seeked / && $2 > 14 && $2 < 18 {seek=1}
       /^ended / && $2 > 23 {end=1}
       END {exit !(ready && seek && end)}' "screenshots/$format.log"
done
