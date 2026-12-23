"""Apply coordinated release metadata to generated native bundles."""
import json
import plistlib
import re
import sys
from pathlib import Path

platform, resources, contents, generated = sys.argv[1:]
resources, contents, generated = map(Path, (resources, contents, generated))
manifest = json.loads(Path("pixa-release.json").read_text())
settings = manifest["platforms"][platform]
plist = contents / "Info.plist"
info = plistlib.loads(plist.read_bytes())
assert info["CFBundleIdentifier"] == settings["bundle"], info["CFBundleIdentifier"]
assert info.get("MinimumOSVersion", info.get("LSMinimumSystemVersion")) == settings["minimum"]
info.update(CFBundleName=manifest["name"], CFBundleDisplayName=manifest["name"],
            CFBundleShortVersionString=manifest["version"], CFBundleVersion=manifest["build"])
plist.write_bytes(plistlib.dumps(info))
shell = resources / "Lite/index.html"
html = shell.read_text()
html = re.sub(r"Version 0\.\d+\.\d+ · Project Independence · [^<]{1,70}(?=</small>)",
              'Version 0.7.0 · Unified Native Edition · Build 1', html)
html = html.replace("Stremio Lite PI", "Pixa").replace("Stremio Lite Home", "Pixa Home")
html = html.replace("<h1>Stremio Lite</h1>", "<h1>Pixa</h1>").replace(" Stremio Lite</a>", " Pixa</a>")
html = html.replace("<title>Stremio Lite</title>", "<title>Pixa</title>")
html = html.replace("</body>", """<script>
(function(){
  var info=document.getElementById('liteHeaderInfo');
  if(info){info.title='Pixa · Your Personal Media Hub';}
  function persistPlayback(){
    if(typeof playingRecord==='undefined'||!playingRecord||!playingRecord.native||
       !el('autoSync').checked)return;
    syncProgress(true);
  }
  document.addEventListener('visibilitychange',function(){
    if(document.hidden)persistPlayback();
  });
  window.addEventListener('pagehide',persistPlayback);
})();
</script></body>""")
if platform == "mac":
    html = html.replace("</head>", """<style>
#discover #discoverMovies .discoverRail,#discover #discoverWeeklyPicks .discoverRail{
  gap:var(--mac-art-gap);
}
#discover #discoverMovies .discoverCard,#discover #discoverWeeklyPicks .discoverCard{
  flex:0 0 var(--mac-poster)!important;width:var(--mac-poster)!important;
  min-width:0!important;margin:0!important;padding:0!important;
}
#discover #discoverMovies .discoverArt,#discover #discoverWeeklyPicks .discoverArt{
  padding:0!important;width:var(--mac-poster)!important;
  height:calc(var(--mac-poster) * 1.5)!important;border-radius:var(--mac-art-radius)!important;
}
#discover #discoverCatalog :is(#results,#serviceResults) .tile{
  width:var(--mac-poster)!important;margin:0!important;padding:0!important;
}
</style></head>""")
shell.write_text(html)
main = generated / "main.m"
main.write_text(main.read_text().replace('@"Stremio Lite PI"', '@"Pixa"'))
