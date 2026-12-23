"""Prepare one pinned native source tree without merging its platform branch."""
import json
import plistlib
import re
import shutil
import subprocess
import sys
from pathlib import Path

release = Path(__file__).resolve().parent
manifest = json.loads((release / "release.json").read_text())
platform, destination = sys.argv[1:]
settings = manifest["platforms"][platform]
tree = Path(destination).resolve()
subprocess.run(["git", "worktree", "add", "--detach", tree, settings["source"]], check=True,
               cwd=release.parent)

def edit(path, before, after):
    path = tree / path
    text = path.read_text()
    if before not in text:
        raise ValueError(f"{path.name} is missing expected baseline marker: {before}")
    path.write_text(text.replace(before, after))

shutil.copyfile(release / "brand/Pixa-App-Icon.png", tree / "pi/AppIcon.png")
shutil.copyfile(release.parent / "pi/cloud.js", tree / "pi/cloud.js")
shutil.copyfile(release / "finish.py", tree / "pixa-finish.py")
shutil.copyfile(release / "release.json", tree / "pixa-release.json")

plist = tree / "pi/Info.plist"
info = plistlib.loads(plist.read_bytes())
info.update(CFBundleShortVersionString=manifest["version"])
plist.write_bytes(plistlib.dumps(info))

art = tree / "pi/PIArtwork.m"
updated, count = re.subn(r"diskCapacity:\d+\*1024\*1024",
                         f"diskCapacity:{settings['cacheMiB']}*1024*1024", art.read_text())
assert count == 1
art.write_text(updated)

# Preserve native decoder choice. Publish the latest sampled position before a pause.
edit("native/SLPlayer.m", "[self.apple pause];\n    } else {\n        [self.vlc play];",
     """[self.apple pause];
        if (self.ready && !self.closed && !self.seekPending) {
            double position = self.vlc ? self.vlc.time.value.doubleValue / 1000
                                       : CMTimeGetSeconds(self.apple.currentTime);
            if (isfinite(position) && position >= 0) self.savedTime = position;
            self.report(@"checkpoint", self.savedTime, self.savedDuration);
        }
    } else {
        [self.vlc play];""")
edit("native/lite-native.js", "  state.time = time;\n  state.duration = duration;", """  if(event==='checkpoint'){
    state.time=time;
    state.duration=duration;
    if(el('autoSync').checked)syncProgress(true);
    return;
  }
  state.time = time;
  state.duration = duration;""")
edit("native/lite-native.js", "if (el('autoSync').checked && now - (rec.lastCloudAttempt || rec.started) >= (rec.lastCloudAttempt ? 30000 : 5000))", "if (el('autoSync').checked && now - (rec.lastCloudAttempt || rec.started) >= 5000)")
if platform == "mac":
    script = "pi-macos/build.sh"
    edit(script, 'git diff --exit-code "$baseline" -- native lite',
         'git diff --exit-code "$baseline" HEAD -- native lite')
    edit(script, 'python3 pi-macos/adapt.py "$resources" "$work/src" "$app/Contents"',
         'python3 pi-macos/adapt.py "$resources" "$work/src" "$app/Contents"\npython3 pixa-finish.py mac "$resources" "$app/Contents" "$work/src"')
    edit(script, 'Stremio Lite PI', 'Pixa')
    edit(script, '= 0.6.0', '= ' + manifest["version"])
    edit(script, 'Stremio-Lite-PI-0.6.0-Build1-macOS-arm64.dmg', 'Pixa-0.7.0-Build1-macOS-arm64.dmg')
else:
    script = "pi-phone/build.sh"
    edit(script, 'APP="Payload/Stremio Lite PI.app"', 'APP="Payload/Pixa.app"')
    edit(script, 'Stremio-Lite-PI-v', 'Pixa-v')
    if platform == "ipad":
        edit(script, "Build8-iPad-Migration", "Build1-iPad")
    else:
        edit(script, "Build5-iPhone", "Build1-iPhone")
    edit(script, 'python3 pi-phone/adapt.py "$MODE" "$APP" .cache/pi',
         f'python3 pi-phone/adapt.py "$MODE" "$APP" .cache/pi\npython3 pixa-finish.py {platform} "$APP" "$APP" .cache/pi')
