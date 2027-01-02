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
for shared in ("cloud.js", "independence.js", "presentation.js", "collections.js", "discovery-core.js", "discovery-ui.js", "subtitles.js"):
    shutil.copyfile(release.parent / "pi" / shared, tree / "pi" / shared)
if settings.get("playbackBaseline"):
    independence = tree / "pi/independence.js"
    independence.write_text("var pixaLegacyPlayback=true;\n" + independence.read_text())
edit("pi/adapt.py", 'Path("pi/independence.js").read_text()', 'Path("pi/discovery-core.js").read_text() + "\\n" + Path("pi/independence.js").read_text()')
edit("pi/adapt.py", 'Path("pi/collections.js").read_text() +', 'Path("pi/collections.js").read_text() + "\\n" + Path("pi/discovery-ui.js").read_text() +')

# Keep the normal ranking intact unless the user enables MP4-first Smart Auto.
edit("native/bundle-lite.py", 'format:info.format,saverEligible:', 'format:info.format,height:info.height,saverEligible:')
edit("native/bundle-lite.py", '"available.sort(function(a,b){return b.score-a.score});")',
     '"if(pending>0&&pixaMP4First()&&!available.some(function(c){return pixaSourceTier(c)===0})){autoWaiting=true;return}"'
     '"if(pixaMP4First())available=available.filter(function(c){return pixaSourceTier(c)>=0});"'
     '"available.sort(function(a,b){return pixaMP4First()?pixaSourceTier(a)-pixaSourceTier(b)||b.score-a.score:b.score-a.score});")')
edit("native/bundle-lite.py", 'replace("var c=autoChoices.shift();autoCount++;"',
     'replace("autoCount>=3||!autoChoices.length", "(autoCount>=3&&(!pixaMP4First()||nativeSaverEnabled))||!available.length")\n'
     'replace("var c=autoChoices.shift();autoCount++;"')
shutil.copyfile(release / "pixa-source-clarity.js", tree / "pixa-source-clarity.js")
edit("native/bundle-lite.py", "format:info.format,height:info.height,saverEligible:",
     "format:info.format,height:info.height,videoEvidence:pixaVideoEvidence(st),saverEligible:")
edit("native/bundle-lite.py", "pending>0&&pixaMP4First()&&!available.some(function(c){return pixaSourceTier(c)===0})",
     "pending>0&&pixaMP4First()&&(pixaClarityEnabled()||!available.some(function(c){return pixaSourceTier(c)===0}))")
edit("native/bundle-lite.py", '||b.score-a.score:b.score-a.score});")',
     '||b.score-a.score:b.score-a.score});if(pixaClarityEnabled())pixaPreferComparableEncode(available);")')
if platform in ("ipad", "iphone"):
    edit("native/lite-native.js", "var path = (st.url || '').split(/[?#]/)[0];",
         "var path = (st.url || '').split(/[?#]/)[0];\n  try { path = decodeURIComponent(path); } catch (e) {}")
    edit("native/lite-native.js", "formatFrom(st.container||hints.container) || formatFrom(hints.filename)",
         "formatFrom(st.container||hints.container) || formatFrom(st.mimeType||hints.mimeType) || formatFrom(hints.filename)")
    # Keep direct filenames and MIME declarations ahead of provider marketing labels.
    edit("native/lite-native.js", "formatFrom(label.replace(path, ''))",
         "formatFrom(st.filename||st.fileName||hints.fileName) || formatFrom(label.replace(path, ''))")
    edit("native/lite-native.js", "var height = 0, matched;",
         "var height = Number(st.height||hints.height)||0, matched;")
    edit("native/lite-native.js", "var dimensions = /\\b\\d{2,5}\\s*[x×]\\s*(\\d{2,5})",
         "var dimensions = /\\b(\\d{2,5})\\s*[x×]\\s*(\\d{2,5})")
    edit("native/lite-native.js", "while ((matched = dimensions.exec(label))) height = Math.max(height, Number(matched[1] || matched[2] || matched[3]));",
         "while ((matched = dimensions.exec(label))) {\n"
         "    var width=Number(matched[1]), pixels=Number(matched[2]);\n"
         "    var tier=width===1920&&pixels<=1080?1080:width===1280&&pixels<=720?720:pixels;\n"
         "    height=Math.max(height,tier||Number(matched[3]||matched[4]));\n"
         "  }")
    edit("native/bundle-lite.py", 'pixaPreferComparableEncode(available);")',
         'pixaPreferComparableEncode(available);if(!autoCancelled)pixaShowSourceDecision(available,autoCount,nativeSaverEnabled);")')
    edit("native/bundle-lite.py", 'if(nativeSaverEnabled&&!available.length){if(pending>0){autoWaiting=true;return}liteShowSources();',
         'if(nativeSaverEnabled&&!available.length){if(pending>0){autoWaiting=true;return}if(!autoCancelled)pixaShowSourceDecision(available,autoCount,true);liteShowSources();')
if platform == "mac":
    edit("native/lite-native.js", "  var unsupported = ", "  if (/\\b(?:4k|2160p?|uhd)\\b/i.test(label)) height = Math.max(height, 2160);\n  var unsupported = ")
shutil.copyfile(release / "pixa-source-priority.js", tree / "pixa-source-priority.js")
shutil.copyfile(release / "pixa-playback-checkin.js", tree / "pixa-playback-checkin.js")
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

for name in ("SLPlayer.h", "SLPlayer.m", "main.m", "lite-native.js"):
    patch = release / ("audio-" + name + ".inc")
    if patch.exists():
        for before, after in json.loads(patch.read_text()):
            edit("native/" + name, before, after)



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
for asset in ("pixa-tags.js","pixa-tags.css","ipad-experience.py","ipad-experience.js","ipad-experience.css","ipad-progress.js",
              "ipad-home-presentation.js","ipad-cast-page.js","ipad-journal.js","ipad-journal-store.inc"):
    shutil.copyfile(release / asset, tree / asset)

if platform == "mac":
    for overlay in ("adapt.py","SLPlaybackChrome.h","SLPlaybackChrome.m"):
        shutil.copyfile(release.parent / "macos" / overlay, tree / "macos" / overlay)
    shutil.copyfile(tree / "native/AppIcon.png", tree / "pi/AppIcon.png")
    for overlay in ("desktop.js","smoke.cjs"):
        shutil.copyfile(release.parent / "pi-macos" / overlay, tree / "pi-macos" / overlay)
    for asset in ("intelligent-discovery.js", "mac-taste.js", "mac-experience.js", "mac-interface.js", "mac-interface.css", "mac-library.js", "episode-reconcile-core.js", "mac-reconcile.js", "mac-reconcile-store.inc"):
        shutil.copyfile(release / asset, tree / asset)
    edit("macos/SLMacPlatform.m", 'initWithTitle:@"Stremio Lite"', 'initWithTitle:@"Pixa"')
    edit("macos/SLMacPlatform.m", 'addItemWithTitle:@"Quit Stremio Lite"', 'addItemWithTitle:@"Quit Pixa"')
    script = "pi-macos/build.sh"
    edit(script, " native/account-bridge.js", "")
    edit(script, "-framework AVKit ", "-framework AVKit -framework CoreAudio ")
    edit(script, "curl -fsSL --retry 3", "curl -fsSL --connect-timeout 15 --max-time 150 --retry 3 --retry-max-time 250")

    edit(script, 'git diff --exit-code "$baseline" -- native lite',
         'git diff --exit-code "$baseline" HEAD -- native lite')
    edit(script, 'python3 pi-macos/adapt.py "$resources" "$work/src" "$app/Contents"',
         'python3 pi-macos/adapt.py "$resources" "$work/src" "$app/Contents"\npython3 pixa-finish.py mac "$resources" "$app/Contents" "$work/src"')
    edit(script, 'Stremio Lite PI', 'Pixa')
    edit(script, '= 0.6.0', '= ' + manifest["version"])
    edit(script, 'CFBundleVersion raw "$app/Contents/Info.plist")" = 1', f'CFBundleVersion raw "$app/Contents/Info.plist")" = {settings.get("build", manifest["build"])}')
    edit(script, 'Stremio-Lite-PI-0.6.0-Build1-macOS-arm64.dmg', f'Pixa-{manifest["version"]}-Build{settings.get("build", manifest["build"])}-macOS-arm64.dmg')
else:
    script = "pi-phone/build.sh"
    edit(script, " native/account-bridge.js", "")

    edit(script, 'APP="Payload/Stremio Lite PI.app"', 'APP="Payload/Pixa.app"')
    edit(script, 'Stremio-Lite-PI-v', 'Pixa-v')
    if platform in ("ipad", "iphone"):
        icon = subprocess.check_output(["git","show","pre-independence-stable-ipad-v0.5.2-build59:native/AppIcon.png"],cwd=release.parent)
        (tree / "pi/AppIcon.png").write_bytes(icon)
        edit("pi/smoke.cjs", "piLiked:true,piGenres:['Comedy']", "piLiked:true,piOriginalLanguage:'en',piGenres:['Comedy']")
        if platform == "ipad":
            edit(script, "Build8-iPad-Migration", f'Build{settings.get("build", manifest["build"])}-iPad')
        else:
            shutil.copyfile(release / "iphone-layout.css", tree / "iphone-layout.css")
            edit(script, "Build5-iPhone", f'Build{settings["build"]}-iPhone')
        for asset in ("intelligent-discovery.js","mac-taste.js","mac-experience.js","mac-interface.js","mac-interface.css","mac-library.js","ipad-experience.py","ipad-experience.js","ipad-journal.js","ipad-journal-store.inc","ipad-home-presentation.js","ipad-cast-page.js","ipad-experience.css","ipad-progress.js","episode-reconcile-core.js","mac-reconcile.js","mac-reconcile-store.inc"):
            shutil.copyfile(release / asset, tree / asset)
        shutil.copyfile(release / "ipad-artwork-scheme.inc", tree / "ipad-artwork-scheme.inc")
        artwork = tree / "pi/PIArtwork.m"
        code = artwork.read_text()
        code = code.replace("void PIArtworkRequest(id value, void (^reply)(id, NSString *))",
                            "void PIArtworkBytes(id value, void (^reply)(NSData *, NSString *))")
        code = code.replace('reply(nil, @"Artwork URL unsupported.");',
                            'dispatch_async(dispatch_get_main_queue(), ^{ reply(nil,nil); });')
        start = code.index("        NSString *encoded = data.length")
        end = code.index("\n    };", start)
        code = code[:start] + """        dispatch_async(dispatch_get_main_queue(), ^{ reply(data,response.MIMEType.lowercaseString); });""" + code[end:]
        artwork.write_text(code + """
void PIArtworkRequest(id value, void (^reply)(id, NSString *)) {
    PIArtworkBytes(value, ^(NSData *data, NSString *mime) {
        if (!data.length) { reply(nil, @"Thumbnail unavailable."); return; }
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0), ^{
            NSString *encoded = [NSString stringWithFormat:@"data:%@;base64,%@",mime,[data base64EncodedStringWithOptions:0]];
            dispatch_async(dispatch_get_main_queue(), ^{ reply(encoded,@""); });
        });
    });
}
""")
        header = tree / "pi/PIArtwork.h"
        header.write_text(header.read_text() + "\nvoid PIArtworkBytes(id value, void (^reply)(NSData *, NSString *));\n")
        import runpy
        runpy.run_path(str(release / "ipad-experience.py"))["update_baseline_test"](tree / "pi/smoke.cjs")
        transport = (release.parent / "pi-macos/desktop.js").read_text().split("var piMacSearch=new Set()", 1)[1]
        (tree / "ipad-search-transport.js").write_text("var piMacSearch=new Set()" + transport)
    edit(script, 'python3 pi-phone/adapt.py "$MODE" "$APP" .cache/pi',
         f'python3 pi-phone/adapt.py "$MODE" "$APP" .cache/pi\npython3 pixa-finish.py {platform} "$APP" "$APP" .cache/pi')
    if platform == "iphone":
        edit("pi-phone/smoke.cjs", "    assert.ok(Math.abs(await cardWidth('#libraryresults",
             "    await page.getByRole('button',{name:'Browse saved titles'}).click();\n    assert.ok(Math.abs(await cardWidth('#libraryresults")
        edit("pi-phone/smoke.cjs", "Version 0.6.0 · Project Independence · iPhone Build 5",
             "Version 0.7.1 · Personalised Discovery Edition · Build 1")
