"""Build the isolated Pixa preview from the proven PI shell and web player."""
from pathlib import Path
import json
import shutil
import subprocess
import sys
import tempfile

out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory() as work:
    root = Path(work)
    shell = root / "Lite/index.html"
    for cmd in [
        ["native/bundle-lite.py", shell],
        ["macos/bundle.py", shell],
        ["pi/adapt.py", root, "--shell-only"],
        ["macos/adapt.py", root / "native"],
        ["pi-macos/adapt.py", root, root / "native", root],
    ]:
        subprocess.run([sys.executable, *map(str, cmd)], check=True)
    html = shell.read_text()
web = Path("lite/index.html").read_text()

def replace(old,new):
    global html
    if html.count(old) != 1:
        raise ValueError("Unexpected shell marker: "+old[:100])
    html = html.replace(old,new,1)

def restore(start,end):
    global html
    a = html.index(start)
    b = html.index(end,a)
    c = web.index(start)
    d = web.index(end,c)
    html = html[:a]+web[c:d]+html[b:]

restore("el('play').onclick=function(){", ";el('copy').onclick")
restore("function liteDiscoverTrailer(", "function discoverWeekStart(")
replace("  frame.src=page+'?video='+encodeURIComponent(key);",
        "  frame.src=page+'?video='+encodeURIComponent(key);\n"
        "  var fallback=node('a','Open on YouTube',dialog);fallback.href='https://www.youtube.com/watch?v='+key;"
        "fallback.target='_blank';fallback.rel='noopener noreferrer';")
replace(Path("macos/trailer-routing.js").read_text(), "var liteOpenTrailerPopup=null;\n"+Path("macos/trailer-routing.js").read_text())
replace("function startLitePlayback(record, source, media) { liteConfigurePlaybackSegments(record,source,media);nativePlay(record,nativeSource(source),media.name||media.id); }",
        "function startLitePlayback(record,source,media){liteConfigurePlaybackSegments(record,source,media);el('play').click();}")
a=web.index("if(v.error){attempt();return}")
b=web.index("autoTimer=setTimeout(check,500)}",a)
replace("if(rec.native.phase==='failed'){attempt();return}if(rec.native.phase!=='loading')return;",web[a:b])
replace("bindNativeVideo();function applePreferred(){return false}","function applePreferred(){return false}")
replace("var nativeHandler = window.webkit.messageHandlers.stremioMedia;", "var nativeHandler={postMessage:function(message){pixaMedia(message.action,message);}};")
replace("var nativeUIKitOnline = !!window.liteNativeUIKit;","var nativeUIKitOnline = false;")
a=html.index("function piData(action,value,done)")
b=html.index("function piText(",a)
html=html[:a]+"""function piData(action,value,done){
  Promise.resolve().then(function(){return pixaBridge(action,value);}).then(
    function(result){done(null,result);},function(error){done(error);});
}
"""+html[b:]
replace("function liteSampleCurrentAudio(record, time, done) { return sampleNativeSubtitleAudio(done); }",
        "function liteSampleCurrentAudio(record,time,done){done(0,[]);return function(){};}")
replace("function liteNativeIsolating(){return document.documentElement.classList.contains('nativePlayback')&&!el('player').hidden}",
        "function liteNativeIsolating(){return !!(playingRecord&&!el('player').hidden&&!v.paused)}")
replace("  if (source.format && ['mkv', 'mp4', 'hls'].indexOf(source.format) < 0) return 'Unsupported container';",
        "  if (!pixaCanAttempt(source,[st.name,st.title,st.description,(st.behaviorHints||{}).filename].join(' '))) return 'Unsupported container or codec for this browser';")
# Manual source selection and direct URL playback have the same capability checks.
replace("if((info.format==='mkv'&&!el('nativeMkv').checked)||(nativeSaverEnabled&&!nativeBatterySource(st,info)))",
        "if(!pixaCanAttempt(info,[st.name,st.title,st.description,(st.behaviorHints||{}).filename].join(' '))||(info.format==='mkv'&&!el('nativeMkv').checked)||(nativeSaverEnabled&&!nativeBatterySource(st,info)))")
a=html.index("download.onclick=function(){\n  var meta=m.downloadMeta||m;")
b=html.index(";if(m.quickResume&&!chosen",a)
html=html[:a]+"""download.onclick=function(){var link=document.createElement('a');link.href=st.url;link.download='';
link.rel='noopener noreferrer';link.target='_blank';document.body.appendChild(link);link.click();link.remove()}"""+html[b:]
# Avoid invoking a native download queue. Keep download available on individual sources.
a=html.index("function nativeDownloadAction(")
b=html.index("\nfunction ",a+1)
html=html[:a]+"function nativeDownloadAction(){}"+html[b:]
html=html.replace("localStorage","pixaStorage")
html=html.replace("window.webkit.messageHandlers.stremioMedia.postMessage({action:'connectTrakt',url:url});","window.open(url,'_blank','noopener,noreferrer');")
html=html.replace("Version 0.6.0 · Project Independence · macOS Build 1","Version 0.6.0 — Web Build 1")
html=html.replace("Stremio Lite PI","Pixa").replace("Stremio Lite","Pixa")
html=html.replace("<span>◆</span> Pixa","Pixa")
html=html.replace("Mac Playback Quality","Web Playback Quality")
html=html.replace("Import configuration from another Pixa device.","Import configuration from an existing Project Independence device.")
html=html.replace("No Stremio title identifier available","No compatible title identifier available")
html=html.replace("Safari requires a tap. Press Play / pause below or use Apple player.","Tap Play to start playback.")
html=html.replace("Safari requires a tap. Press Play or choose Sources.","Tap Play or choose another compatible source.")
# Retain legacy protocol names in optional migration, but hide desktop-native-only settings.
html=html.replace("piMacCache.piRender=piMacCacheStats;", "piMacCache.hidden=true;")
a=html.index("var piMacQuality=node(");b=html.index("document.addEventListener('keydown'",a)
html=html[:a]+html[b:]
a=html.index("var piMacCache=piSettingsCard");b=html.index("var piMacSearch=null",a)
html=html[:a]+html[b:]
# Browsers do not share Keychain. Use an origin-local index and isolate preferences.
replace("</head>", """<meta name="theme-color" content="#0B0B14">
<link rel="manifest" href="./manifest.webmanifest"><link rel="stylesheet" href="./pixa.css">
<script src="./storage.js"></script><script src="./transfer-crypto.js"></script><script src="./bridge.js"></script>
<script defer src="./brand-loader.js"></script></head>""")
replace("var saved=piProfile;",Path("pixa/desktop.js").read_text()+"\nvar saved=piProfile;")
replace("<header>","""<aside id="pixa-launch" role="status"><strong>Pixa</strong><p>Your Personal Media Hub</p></aside><header>""")
(out/"index.html").write_text(html)
for name in ["storage.js","transfer-crypto.js","bridge.js","brand-loader.js","pixa.css","sw.js","offline.html"]:
    shutil.copyfile(Path("pixa")/name,out/name)
shutil.copyfile("lite/trailer.html",out/"trailer.html")
shutil.copyfile("Resources/ThirdPartyNotices.txt",out/"ThirdPartyNotices.txt")
shutil.copyfile("LICENSE.md",out/"LICENSE.md")
manifest={"name":"Pixa — Your Personal Media Hub","short_name":"Pixa","description":"Your Personal Media Hub",
          "id":"./","start_url":"./","scope":"./","display":"standalone","theme_color":"#0B0B14",
          "background_color":"#0B0B14","icons":[]}
brand=Path("pixa/brand")
for name,size,purpose in [("pixa-192.png","192x192","any"),("pixa-512.png","512x512","any"),("pixa-maskable.png","512x512","maskable")]:
    if (brand/name).exists():
        shutil.copyfile(brand/name,out/name)
        manifest["icons"].append({"src":"./"+name,"sizes":size,"type":"image/png","purpose":purpose})
if (brand/"pixa-192.png").exists():
    for name in ("favicon.ico","pixa-16.png","pixa-32.png","pixa-48.png","pixa-180.png","pixa-wordmark.svg"):
        shutil.copyfile(brand/name,out/name)
    html=html.replace("</head>", '<link rel="icon" href="./favicon.ico" sizes="any">'
        '<link rel="icon" href="./pixa-32.png" type="image/png" sizes="32x32">'
        '<link rel="apple-touch-icon" href="./pixa-180.png"></head>')
    html=html.replace('aria-label="Stremio Lite Home">Pixa','aria-label="Pixa Home">Pixa')
    html=html.replace('aria-label="Pixa Home">Pixa','aria-label="Pixa Home"><img src="./pixa-48.png" alt="">Pixa')
    html=html.replace('role="status"><strong>Pixa', 'role="status"><img src="./pixa-192.png" alt=""><strong>Pixa')
    (out/"index.html").write_text(html)
(out/"manifest.webmanifest").write_text(json.dumps(manifest,indent=2)+"\n")
(out/".build-source").write_text(subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip()+"\n")
