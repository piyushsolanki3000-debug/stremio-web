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
for shared in ("cloud.js", "independence.js", "presentation.js", "collections.js", "discovery-core.js", "discovery-ui.js", "search-core.js"):
    shutil.copyfile(release.parent / "pi" / shared, tree / "pi" / shared)
edit("pi/adapt.py", 'Path("pi/independence.js").read_text()', 'Path("pi/discovery-core.js").read_text() + "\\n" + Path("pi/search-core.js").read_text() + "\\n" + Path("pi/independence.js").read_text()')
edit("pi/adapt.py", 'Path("pi/collections.js").read_text() +', 'Path("pi/collections.js").read_text() + "\\n" + Path("pi/discovery-ui.js").read_text() +')
if platform == "mac":
    shutil.copyfile(release / "mac-ui.css", tree / "pixa-mac-ui.css")
    shutil.copyfile(release / "mac-ui.js", tree / "pixa-mac-ui.js")

shutil.copyfile(release / "finish.py", tree / "pixa-finish.py")
shutil.copyfile(release / "release.json", tree / "pixa-release.json")

plist = tree / "pi/Info.plist"
info = plistlib.loads(plist.read_bytes())
info.update(CFBundleShortVersionString=manifest["version"])
plist.write_bytes(plistlib.dumps(info))

art = tree / "pi/PIArtwork.m"
updated, count = re.subn(r"diskCapacity:\d+\*1024\*1024",
                         f"diskCapacity:{settings['cacheMiB']}*1024*1024", (release.parent / "pi/PIArtwork.m").read_text())
assert count == 1
if platform != "mac":
    start = updated.index("        NSURL *directory =")
    end = updated.index("        NSURLSessionConfiguration *config", start)
    updated = updated[:start] + (
        "        PIMacCache = [[NSURLCache alloc] initWithMemoryCapacity:1024*1024\n"
        f'            diskCapacity:{settings["cacheMiB"]}*1024*1024 diskPath:@"PIThumbsV1"];\n'
    ) + updated[end:]
    shutil.copyfile(release.parent / "pi/PIArtwork.h", tree / "pi/PIArtwork.h")
    with (tree / "pi/PIArtwork.h").open("a") as header:
        header.write('\nvoid PIMacArtworkControl(NSString *action, void (^reply)(id, NSString *));\n')
    edit("native/LaunchScreen.storyboard", '                        <viewLayoutGuide', """                        <subviews>
                            <label text="Pixa" textAlignment="center" translatesAutoresizingMaskIntoConstraints="NO" id="pixa-name">
                                <fontDescription key="fontDescription" type="boldSystem" pointSize="32"/>
                                <color key="textColor" white="1" alpha="1" colorSpace="custom" customColorSpace="genericGamma22GrayColorSpace"/>
                            </label>
                            <label text="Your Personal Media Hub" textAlignment="center" translatesAutoresizingMaskIntoConstraints="NO" id="pixa-tagline">
                                <fontDescription key="fontDescription" type="system" pointSize="15"/>
                                <color key="textColor" white="0.75" alpha="1" colorSpace="custom" customColorSpace="genericGamma22GrayColorSpace"/>
                            </label>
                        </subviews>
                        <constraints>
                            <constraint firstItem="pixa-name" firstAttribute="centerX" secondItem="safe" secondAttribute="centerX" id="pixa-x"/>
                            <constraint firstItem="pixa-name" firstAttribute="centerY" secondItem="safe" secondAttribute="centerY" constant="-10" id="pixa-y"/>
                            <constraint firstItem="pixa-tagline" firstAttribute="centerX" secondItem="safe" secondAttribute="centerX" id="tag-x"/>
                            <constraint firstItem="pixa-tagline" firstAttribute="top" secondItem="pixa-name" secondAttribute="bottom" constant="8" id="tag-y"/>
                        </constraints>
                        <viewLayoutGuide""")

art.write_text(updated)

edit("native/main.m", 'if ([event isEqual:@"progress"] || [event hasPrefix:@"seek"]',
     'if ([event isEqual:@"progress"] || [event isEqual:@"checkpoint"] || [event hasPrefix:@"seek"]')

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
    rec.pixaPriorityCheckpoint=true;
    if(el('autoSync').checked)syncProgress(true);
    return;
  }
  state.time = time;
  state.duration = duration;""")
edit("native/lite-native.js", "if (el('autoSync').checked && now - (rec.lastCloudAttempt || rec.started) >= (rec.lastCloudAttempt ? 30000 : 5000))", "if (el('autoSync').checked && now - (rec.lastCloudAttempt || rec.started) >= 5000)")
edit("native/lite-native.js", "  state.phase = 'closed';\n  if (event", "  state.phase = 'closed';\n  rec.pixaPriorityCheckpoint=true;\n  if (event")
edit("native/lite-native.js", "        }else saveLocal();\n      }\n      return;", """        }else saveLocal();
        if(el('autoSync').checked&&rec.item&&rec.account===auth&&!rec.awaitResume&&
           !rec.completionQueued&&duration>0&&isFinite(time)&&time>=0){
          rec.pixaPriorityCheckpoint=true;
          syncProgress(true,{record:rec,offset:Math.round(time*1000),duration:Math.round(duration*1000)});
        }
      }
      return;""")
edit("pi/independence.js", "if(!error&&typeof piCloudSchedule==='function')piCloudSchedule();", """if(!error&&typeof piCloudSchedule==='function'){
      var record=typeof playingRecord!=='undefined'&&playingRecord;
      var urgent=record&&record.pixaPriorityCheckpoint&&rows.some(function(row){return row._id===record.item;});
      if(urgent)record.pixaPriorityCheckpoint=false;
      piCloudSchedule(urgent===true);
    }""")
if platform == "mac":
    edit("macos/SLMacPlatform.m", 'initWithTitle:@"Stremio Lite"', 'initWithTitle:@"Pixa"')
    edit("macos/SLMacPlatform.m", 'addItemWithTitle:@"Quit Stremio Lite"', 'addItemWithTitle:@"Quit Pixa"')
    # Eliminate the 13px vertical overlap between open menu panels (57 + height - 160 = height - 103)
    # and the timeline slider (height - 116), and give panels a crisper translucent edge.
    edit("macos/SLPlaybackChrome.m",
         "CGFloat panelWidth = MIN(324,MAX(1,width-24));",
         "CGFloat panelWidth = MIN(340,MAX(1,width-24));")
    edit("macos/SLPlaybackChrome.m",
         "CGFloat panelHeight = MIN(NSHeight(self.panel.documentView.frame), MAX(1,height-160));",
         "CGFloat panelHeight = MIN(NSHeight(self.panel.documentView.frame), MAX(1,height-182));")
    edit("macos/SLPlaybackChrome.m",
         "self.panelShell.layer.shadowOffset = CGSizeMake(0,-4);",
         "self.panelShell.layer.shadowOffset = CGSizeMake(0,-4);\n    self.panelShell.layer.borderWidth = 1;\n    self.panelShell.layer.borderColor = [NSColor colorWithWhite:1 alpha:.12].CGColor;")
    script = "pi-macos/build.sh"
    edit(script, 'git diff --exit-code "$baseline" -- native lite',
         'git diff --exit-code "$baseline" HEAD -- native lite')
    edit(script, 'python3 pi-macos/adapt.py "$resources" "$work/src" "$app/Contents"',
         'python3 pi-macos/adapt.py "$resources" "$work/src" "$app/Contents"\npython3 pixa-finish.py mac "$resources" "$app/Contents" "$work/src"')
    edit(script, 'Stremio Lite PI', 'Pixa')
    edit(script, '= 0.6.0', '= ' + manifest["version"])
    edit(script, 'CFBundleVersion raw "$app/Contents/Info.plist")" = 1',
         f'CFBundleVersion raw "$app/Contents/Info.plist")" = {manifest["build"]}')
    edit(script, 'Stremio-Lite-PI-0.6.0-Build1-macOS-arm64.dmg',
         f'Pixa-{manifest["version"]}-Build{manifest["build"]}-macOS-arm64.dmg')
else:
    script = "pi-phone/build.sh"
    edit(script, 'APP="Payload/Stremio Lite PI.app"', 'APP="Payload/Pixa.app"')
    edit(script, 'Stremio-Lite-PI-v', 'Pixa-v')
    if platform == "ipad":
        edit("pi/smoke.cjs", "piLiked:true,piGenres:['Comedy']", "piLiked:true,piOriginalLanguage:'en',piGenres:['Comedy']")
        edit(script, "Build8-iPad-Migration", f'Build{manifest["build"]}-iPad')
    else:
        edit(script, "Build5-iPhone", f'Build{manifest["build"]}-iPhone')
    edit(script, 'python3 pi-phone/adapt.py "$MODE" "$APP" .cache/pi',
         f'python3 pi-phone/adapt.py "$MODE" "$APP" .cache/pi\npython3 pixa-finish.py {platform} "$APP" "$APP" .cache/pi')
    if platform == "iphone":
        edit("pi-phone/smoke.cjs", "    assert.ok(Math.abs(await cardWidth('#libraryresults",
             "    await page.getByRole('button',{name:'Browse saved titles'}).click();\n    assert.ok(Math.abs(await cardWidth('#libraryresults")
        edit("pi-phone/smoke.cjs", "Version 0.6.0 · Project Independence · iPhone Build 5",
             f'Version {manifest["version"]} · {manifest.get("edition", "Interface Refinement Edition")} · Build {manifest["build"]}')
