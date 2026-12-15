"""Generate the bundled iOS page from the hosted Lite source without modifying it."""
import plistlib
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
html = (root / "lite/index.html").read_text(encoding="utf-8")


def replace(old, new):
    global html
    if html.count(old) != 1:
        raise ValueError(f"Expected one Lite integration marker: {old[:100]}")
    html = html.replace(old, new, 1)


def replace_span(start, end, new):
    first = html.index(start)
    last = html.index(end, first)
    replace(html[first:last], new)


library_toolbar = html[html.index('<div class="libraryTop">'):html.index('<select id="libraryKind"')]
library_ids = {'libMovies':'nativeDownloadMovies','libTV':'nativeDownloadTV',
               'libSearchToggle':'nativeDownloadSearchToggle','librarySort':'nativeDownloadSort',
               'libSearchRow':'nativeDownloadSearchRow','libraryQuery':'nativeDownloadQuery'}
for old, new in library_ids.items():
    library_toolbar = library_toolbar.replace(f'id="{old}"', f'id="{new}"')
library_toolbar = library_toolbar.replace('Search library','Search downloads').replace('Sort library','Sort downloads')

replace('</nav><section id="signInPanel"',
        '<button id="nativeDownloadsNav" aria-label="Downloads"><svg viewBox="0 0 24 24" fill="none" '
        'stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 18v3h16v-3"/>'
        '</svg><span>Downloads</span></button></nav><section id="nativeDownloads" hidden>'
        '<div id="nativeDownloadToolbar">' + library_toolbar + '</div>'
        '<div id="nativeDownloadDetailHeader" hidden><h2 id="nativeDownloadHeading"></h2>'
        '<button id="nativeDownloadBack" aria-label="Close downloaded title">×</button></div>'
        '<p id="nativeDownloadStatus" role="status"></p><div id="nativeDownloadRows"></div></section>'
        '<section id="signInPanel"')
replace('<button id="login">Sign in</button>',
        '<button id="login">Sign in</button><button id="nativeOfflineNav">Downloads</button>')
replace('<label><input type="checkbox" id="applePreference"> Use Apple video player</label>',
        '<label hidden><input type="checkbox" id="applePreference" checked></label>'
        '<label><input type="checkbox" id="nativeMkv" checked> MKV support</label>'
        '<label><input type="checkbox" id="nativeBatterySaver"> Battery Saver</label>')
replace('> MP4 · 720p / 1080p</label>', '> Smart compatibility · up to 1080p</label>')
replace_span('<details><summary>Download manager', '</details><label>Preferred provider',
             '<details hidden><summary>Download manager</summary><div id="downloadList"></div>')
replace('<div class="settingsCard"><h3>Trakt sync</h3>',
        '<div class="settingsCard"><h3>Battery Efficiency</h3>'
        '<p>Local playback diagnostics. No background polling or uploads.</p>'
        '<label><input type="checkbox" id="batteryEnabled" checked> Record playback sessions</label>'
        '<label>Benchmark startup buffer allowance (seconds) <input id="batteryEarlyLimit" type="number" min="0" max="10" step="0.5" value="2"></label>'
        '<label>Benchmark ongoing buffer allowance (seconds) <input id="batteryOngoingLimit" type="number" min="0" max="10" step="0.5" value="1"></label>'
        '<details><summary>Developer playback experiments</summary>'
        '<label><input id="labLegacyScheduler" type="checkbox"> Use Build 3 scheduling and bridge cadence for the next MKV</label>'
        '<label><input id="labBuild4Comparison" type="checkbox"> Build 4 packet allocation and resume ordering (next MKV)</label>'
        '<label><input type="checkbox" id="labCompressedMKV"> Experimental compressed-sample MKV (H.264 + AAC/AC3, text subtitles)</label>'
        '<label><input type="checkbox" id="labNativeMKVNetwork"> Experimental NSURLSession ranges (compressed MKV only)</label>'
        '<label><input type="checkbox" id="labLegacyMKVRanges"> Compare Build 10-style 256 KiB ranges</label>'
        '<label>Compatibility MKV renderer <select id="labRenderer"><option value="metal">Metal compatibility</option>'
        '<option value="apple">Apple decoded samples (experimental)</option></select></label>'
        '<label>Next MKV profiling <select id="labProfilingMode"><option value="off">Disabled</option>'
        '<option value="light">Lightweight CPU and operation counters (75 seconds)</option>'
        '<option value="detail">Detailed thread profiling (30 seconds)</option></select></label>'
        '<p>To compare input paths, play the same source from the catalog and from Downloads using the same renderer.</p>'
        '<p>Profiling runs are excluded from controlled benchmarks.</p></details>'
        '<button id="labExportRaw">Share raw session archive</button>'
        '<button id="batteryRefresh">Refresh diagnostics</button>'
        '<button id="batteryCopy">Copy diagnostic report</button>'
        '<button id="batteryClear">Clear session history</button>'
        '<p id="batteryStatus" role="status"></p><div id="batteryResults"></div></div>'
        '<div class="settingsCard"><h3>Trakt sync</h3>')
bundle = plistlib.loads((root / 'native/Info.plist').read_bytes())
replace("if(Date.now()-autoLast>=300000)autoRun()", "if(!document.documentElement.classList.contains('nativePlayback')&&Date.now()-autoLast>=300000)autoRun()")
replace("setInterval(function(){renewToken(false)},60000)", "setInterval(function(){if(!document.documentElement.classList.contains('nativePlayback'))renewToken(false)},60000)")
replace("if(Date.now()-historyLast>=900000)autoHistory()", "if(!document.documentElement.classList.contains('nativePlayback')&&Date.now()-historyLast>=900000)autoHistory()")
version = bundle['CFBundleShortVersionString']
build = bundle['CFBundleVersion']
replace('Version 156 · Legacy iPad edition', f'Stremio Lab {version} · Build {build} · Shared accounts read-only')
html = html.replace('Stremio Lite', 'Stremio Lab')
seek_input = '<input id="seek" aria-label="Playback position" type="range" min="0" max="1000" value="0">'
replace(seek_input, '<div id="nativeSeekTarget">' + seek_input + '</div>')
replace("liteSeek.addEventListener('touchstart',", "el('nativeSeekTarget').addEventListener('touchstart',")
replace("liteSeek.addEventListener('mousedown',", "el('nativeSeekTarget').addEventListener('mousedown',")
replace('<body><header>', '<body class="compactTitleActions nativeTopNavigation"><header>')
replace('</head>', '''<style>
body.liteBoot:after { display:none !important; }
body.liteBoot { overflow:auto !important; }
body > nav #homeSearchToggle { min-height: 56px !important; }
html.nativePlayback, html.nativePlayback body.cleanPlayer,
html.nativePlayback body.cleanPlayer #player,
html.nativePlayback body.cleanPlayer #player #videoWrap.expanded { background:transparent !important; }
html.nativePlayback #video { opacity:0; }
body.liteCustom #videoWrap.expanded #customControls #nativeSeekTarget {
  display:flex; align-items:center; order:-1; flex:0 0 100%; width:100%; height:56px;
  touch-action:none; cursor:pointer; -webkit-user-select:none; -webkit-touch-callout:none;
}
body.liteCustom #videoWrap.expanded #customControls #clock { order:-2; }
body.liteCustom #videoWrap.expanded #customControls #nativeSeekTarget #seek {
  flex:1 1 auto!important; width:100%!important; pointer-events:none; margin:0!important;
}
body.liteCustom #videoWrap.expanded #customControls #nativeSeekTarget #seek::-webkit-slider-runnable-track {
  height:7px;
}
body.liteCustom #videoWrap.expanded #customControls #nativeSeekTarget #seek::-webkit-slider-thumb {
  width:16px; height:16px; margin-top:-4.5px;
}

body.detailView.compactTitleActions #detail .heroActions { gap:0; }
body.detailView.compactTitleActions #detail .heroActions button.heroResume,
body.detailView.compactTitleActions #detail .heroActions button.libraryIcon,
body.detailView.compactTitleActions #detail .heroActions button.heroDownload {
  margin-right:8px!important;
}
body.detailView.compactTitleActions #detail .heroActions button.heroResume svg {
  margin-right:8px!important;
}
.nativeDownloadDialog { position:fixed; top:0; right:0; bottom:0; left:0; z-index:10000; background:rgba(0,0,0,.75); display:flex; align-items:center; justify-content:center; padding:16px; }
.nativeDownloadDialog > div { width:100%; max-width:560px; max-height:85vh; overflow:auto; -webkit-overflow-scrolling:touch; background:#000; padding:16px; border-radius:12px; }
.nativeDownloadDialog button { margin:4px; }
.nativeDownloadDialog .nativeDownloadSource { display:flex; justify-content:space-between; align-items:center; text-align:left; width:calc(100% - 8px); }
.nativeDownloadDialog .nativeDownloadSize { flex:none; margin-left:12px; color:#ddd; font-variant-numeric:tabular-nums; }
#nativeDownloads { padding:0!important; margin:0!important; min-height:0!important; background:#000!important; border:0; }
#nativeDownloadDetailHeader { display:flex; align-items:center; justify-content:space-between; }
#nativeDownloadDetailHeader h2 { margin:12px 0; }
#nativeDownloadBack { border:0; border-radius:50%; width:40px; height:40px; padding:0; font-size:24px; }
.nativeDownloadTimestamp { color:#aaa; font-size:13px; }
#nativeDownloads .nativeDownloadGrid { display:flex; flex-wrap:wrap; align-items:flex-start; margin:0 -5px; }
#nativeDownloads .nativeDownloadTile { display:block; flex:0 0 126px; width:126px; margin:5px 5px 10px; padding:0; border:0; background:transparent; text-align:left; }
#nativeDownloads .nativeDownloadTile img,#nativeDownloads .nativeDownloadTile .liteArtFrame,#nativeDownloads .nativeDownloadTile .nativeDownloadPlaceholder { display:block; width:126px; height:189px; object-fit:contain; background:#191919; border-radius:10px; }
#nativeDownloads .nativeDownloadTile strong,#nativeDownloads .nativeDownloadTile small { display:block; margin-top:4px; }
#nativeDownloads .nativeDownloadTile small { color:#bbb; }
#nativeDownloads .nativeDownloadPlaceholder { box-sizing:border-box; padding:12px; }
@media(max-width:600px){#nativeDownloads .nativeDownloadTile { flex-basis:108px; width:108px; }#nativeDownloads .nativeDownloadTile img,#nativeDownloads .nativeDownloadTile .liteArtFrame,#nativeDownloads .nativeDownloadTile .nativeDownloadPlaceholder { width:108px; height:162px; }}
#nativeDownloadRows article { display:flex; align-items:flex-start; padding: 14px 0; border-bottom: 1px solid #42404a; overflow-wrap:break-word; }
.nativeDownloadPoster { position:relative; display:flex; align-items:center; justify-content:center; flex:0 0 104px; height:156px; margin-right:16px; border-radius:8px; overflow:hidden; background:#202020; text-align:center; }
.nativeDownloadPoster img { position:absolute; width:100%; height:100%; object-fit:cover; }
.nativeDownloadPoster span { padding:8px; font-size:12px; }
.nativeDownloadDetails { flex:1; min-width:0; }
.nativeDownloadMeta { color:#ccc; font-size:13px; }
.nativeDownloadSynopsis { color:#ddd; font-size:14px; }
#nativeDownloadRows p { margin: 8px 0; }
#nativeDownloadRows progress { display:block; width:100%; max-width:360px; margin:8px 0; }
.nativeDownloadActions { display:flex; flex-wrap:wrap; }
body #signInPanel #nativeOfflineNav { display:block; width:100%; margin:8px 0 0; }
#nativeSourceStatus:empty, #nativeDownloadStatus:empty { display:none; }
/* V147 related posters: explicit legacy Safari dimensions and specificity */
body.detailView #detail .relatedSection .relatedList .relatedCard{box-sizing:border-box!important;flex:0 0 132px!important;width:132px!important;min-width:132px!important;max-width:132px!important;padding:0!important;align-self:flex-start!important}
body.detailView #detail .relatedSection .relatedList .relatedCard img{box-sizing:border-box!important;display:block!important;width:132px!important;min-width:132px!important;max-width:132px!important;height:198px!important;min-height:198px!important;max-height:198px!important;object-fit:cover!important;object-position:center!important;margin:0!important;border-radius:7px!important}
body.detailView #detail .relatedSection .relatedList .relatedCard strong{height:2.6em!important;min-height:2.6em!important}
@media(max-width:600px){body.detailView #detail .relatedSection .relatedList .relatedCard{flex-basis:112px!important;width:112px!important;min-width:112px!important;max-width:112px!important}body.detailView #detail .relatedSection .relatedList .relatedCard img{width:112px!important;min-width:112px!important;max-width:112px!important;height:168px!important;min-height:168px!important;max-height:168px!important}}
</style></head>''')
def copy_library_toolbar_styles(match):
    css = match.group(0)
    rules = re.findall(r'(#libPanel\s+[^{}]*?)\{([^{}]*)\}', css)
    copies = []
    for selector, declarations in rules:
        if not any(marker in selector for marker in ('.libraryTop','.librarySwitch','.librarySort',
                                                       '#libSearch','#librarySort','#libraryQuery')):
            continue
        if '#libraryKind' in selector:
            continue
        selector = selector.replace('#libPanel','#nativeDownloads')
        for old,new in library_ids.items():
            selector = selector.replace('#'+old,'#'+new)
        copies.append(selector+'{'+declarations+'}')
    return css[:-8]+'\n'.join(copies)+css[-8:]

html = re.sub(r'<style(?:\s[^>]*)?>[\s\S]*?</style>', copy_library_toolbar_styles, html)

replace("if(!auth&&id!=='signInPanel')", "if(!auth&&id!=='signInPanel'&&id!=='nativeDownloads'&&!(id==='player'&&playingRecord&&playingRecord.offline))")
replace("settings:'settingsNav'};['homeNav'", "settings:'settingsNav',nativeDownloads:'nativeDownloadsNav'};['nativeDownloadsNav','homeNav'")
replace("'cwPanel','discover','detail','player'].forEach", "'cwPanel','discover','detail','player','nativeDownloads'].forEach")
replace("auth=d.authKey;try{", "auth=d.authKey;nativeOwner=String((d.user&&(d.user._id||d.user.id))||email.toLowerCase());try{localStorage.setItem('liteNativeOwner',nativeOwner);")
replace("auth=saved;el('remember')", "auth=saved;nativeOwner=localStorage.getItem('liteNativeOwner')||'';el('remember')")
replace("session++;auth=null;addons=[];libraryItems=[]", "session++;auth=null;nativeOwner='';addons=[];libraryItems=[]")

replace_span('function ipadCompatibility(st)', 'function displayTitle',
             (root / "native/lite-native.js").read_text(encoding="utf-8"))
replace("show(stay?'settings':'homePanel');el('library').click()", "if(el('nativeDownloads').hidden)show(stay?'settings':'homePanel');el('library').click()")
replace("auth=null;liteBootDone();show('signInPanel');account('Your session expired.",
        "auth=null;nativeOwner='';liteBootDone();if(el('nativeDownloads').hidden)show('signInPanel');account('Your session expired.")
replace("m.background=meta.background||m.background;if(quickStart&&!el('liteLoadingArt').hidden)liteShowLoadingArt(m);preview.textContent='';", "m.background=meta.background||m.background;m.downloadMeta=meta;if(quickStart&&!el('liteLoadingArt').hidden)liteShowLoadingArt(m);preview.textContent='';")
replace("liteWebTitleDownload(actions,m,function(){return id});", "nativeDownloadAction(actions,m,m);")
replace("liteWebTitleDownload(actions,m,function(){return activeVideo||m.resumeVideo||(ordered.filter(function(episode){return !history[episode.id]})[0]||ordered[0]||{}).id});", "")
replace("liteDownloadEpisode(m,meta,episodeDownload,", "nativeDownloadTitle(m,meta,null,episodeDownload,")
replace("var saved=videos.filter(function(v){return v.id===m.resumeVideo})[0];",
        """nativeDownloadAction(actions,m,meta,function(){
  var targets=seasonTargets();
  var current=(targets.indexOf(activeVideo)>=0&&activeVideo)||(targets.indexOf(m.resumeVideo)>=0&&m.resumeVideo)||
    targets.filter(function(id){return !history[id]})[0]||targets[0];
  function episode(id){return {id:id,label:episodeNames[id]||id};}
  return {current:current&&episode(current),historyError:historyError,
          unwatched:historyError?[]:targets.filter(function(id){return !history[id]}).map(episode)};
});var saved=videos.filter(function(v){return v.id===m.resumeVideo})[0];""")
# The native player uses the HTML overlay for external captions. Do not duplicate
# each external cue in a WebKit text track on the unused HTML video.
replace_span("function rebuildNativeSubs(){", "function nativeMode(", "function rebuildNativeSubs(){nativeUIKitCaptions()}")
replace_span("var lines=[],ct=liteCueTimeForPlayback(", ";if(caption.textContent!==text)",
             "var caption=el('captionText'),text=liteNativeCaptionAt(liteCueTimeForPlayback(t,Number(el('subDelay').value)||0))")
# With UIKit active, the browser owns selection and synchronization only.
replace("function liteShowLoadingArt(media) {", "function liteShowLoadingArt(media) {if(nativeUIKitOnline)return;")
replace("function liteFitLandscape(){", "function liteFitLandscape(){if(nativeUIKitOnline)return;")
replace("    record.catalogSegments=markers;", "    record.catalogSegments=markers;nativeUIKitConfigure();")
replace("  panel.setAttribute('data-mode','postplay');", "  panel.setAttribute('data-mode','postplay');")
replace("  var kind=rec.mediaType==='series'?'tv':'movie';", "  if(nativeUIKitOnline)nativeUIKitMirrorMenu('postplay');\n  var kind=rec.mediaType==='series'?'tv':'movie';")
replace("  caption.setAttribute('data-position',position);", "  caption.setAttribute('data-position',position);nativeUIKitCaptions();")
replace("v.ontimeupdate=function(){liteUpdateSkip();liteRunAutoSync(false);", "v.ontimeupdate=function(){liteUpdateSkip();liteRunAutoSync(false);if(nativeUIKitOnline){nativeUIKitCaptions();return}")
replace("function show(id){if(id!=='player')liteStopAutoSync();",
        "function show(id){if(id!=='player'){liteStopAutoSync();nativeUIKitDismissPending();if(nativeUIKitOnline&&playingRecord&&playingRecord.native&&!el('player').hidden)closeNativePlayback()}")
replace("liteEnter(m,episodeNames[id]||'');liteShowLoadingArt(m)", "liteEnter(m,episodeNames[id]||'');nativeUIKitPrepare(m,el('liteTitle').textContent);liteShowLoadingArt(m)")
replace("if(manual||!el('smartAuto').checked)el('liteSources').click()", "if(manual||!el('smartAuto').checked){el('liteSources').click();if(nativeUIKitOnline)nativeUIKitMirrorMenu('sources')}")
replace("el('litePlayerStatus').textContent='Choose a source';liteShowSources();return", "el('litePlayerStatus').textContent='Choose a source';liteShowSources();if(nativeUIKitOnline)nativeUIKitMirrorMenu('sources');return")
replace("el('retrySources').hidden=false;liteHideLoadingArt()", "el('retrySources').hidden=false;liteHideLoadingArt();if(nativeUIKitOnline){liteShowSources();nativeUIKitMirrorMenu('sources')}")
replace("el('litePlayerStatus').textContent='No compatible add-ons found'", "el('litePlayerStatus').textContent='No compatible add-ons found';if(nativeUIKitOnline){liteShowSources();nativeUIKitMirrorMenu('sources')}")
replace("    next();\n    var info=node('span','',button);",
        "    if(nativeUIKitOnline)image.setAttribute('data-art',candidates[0]||'');else next();\n    var info=node('span','',button);")
replace("b.className='liteSourceChoice';",
        "b.className='liteSourceChoice';b.setAttribute('data-native-source',row.querySelector('strong').textContent);b.setAttribute('data-native-provider',row.querySelector('.sourceProvider').textContent);")
# Refresh a hidden timeline on reveal. Caption and segment checks keep their normal cadence.
clock_start = html.index("var clock=el('clock'),clockText=", html.index('v.ontimeupdate=function()'))
clock_end = html.index("var caption=el('captionText'),text=liteNativeCaptionAt(", clock_start)
clock_code = html[clock_start:clock_end]
replace(clock_code, "if(!el('videoWrap').classList.contains('controlsHidden'))liteNativeTimeline(t);")
replace('function liteResumeRetry(){', 'function liteNativeTimeline(t){' + clock_code + '}function liteResumeRetry(){')
replace("function revealControls(){clearTimeout(fullTimer);",
        "function revealControls(){if(el('videoWrap').classList.contains('controlsHidden')&&v.readyState>=2)liteNativeTimeline(v.currentTime);clearTimeout(fullTimer);")
replace("function applePreferred(){return el('applePreference').checked}", "function applePreferred(){return false}")
replace("function applePreferred(){return false}", "bindNativeVideo();function applePreferred(){return false}")
replace("if(custom&&!fresh){liteCheckpoint();v.pause();",
        "if(custom&&!fresh){liteCheckpoint();closeNativePlayback();v.pause();")
replace("function startSource(automatic){loadSubtitleSources(m.type||type,id,st);",
        "function startSource(automatic){if((info.format==='mkv'&&!el('nativeMkv').checked)||(nativeSaverEnabled&&!nativeBatterySource(st,info))){nativeSaverRejected=true;return}loadSubtitleSources(m.type||type,id,st);closeNativePlayback();")
replace("el('backPlayer').onclick=function(){liteCheckpoint();el('video').pause();exitExpanded();show('detail');var batch=el('detail').querySelector('.streamBatch');if(batch){var popup=el('detail').querySelector('.sourceModal');if(popup)popup.hidden=false;else batch.scrollIntoView()}}",
        "el('backPlayer').onclick=function(){liteCheckpoint();closeNativePlayback();liteClosePanel();exitExpanded();show(playingRecord&&playingRecord.offline?'nativeDownloads':'detail');var rec=playingRecord;if(rec&&!rec.offline&&!rec.awaitResume&&!rec.completionQueued)liteRefreshDetailPosition(rec,playbackTime(),true)}")
replace("el('retrySources').onclick=function(){el('backPlayer').click()}", "el('retrySources').onclick=function(){el('liteSources').click()}")
replace("var ok=!el('compat').checked||rows[i].getAttribute('data-incompatible')!=='yes';",
        "var ok=(el('nativeMkv').checked||rows[i].getAttribute('data-format')!=='mkv')&&"
        "(!nativeSaverEnabled||rows[i].getAttribute('data-saver')==='yes'||(nativeSaverRejected=true,false))&&"
        "(!el('compat').checked||rows[i].getAttribute('data-incompatible')!=='yes');")
replace('No MP4 720p / 1080p sources identified.', 'No compatible sources up to 1080p.')
replace("var reason=ipadCompatibility(st),bad=!!reason;",
        "var info=nativeSource(st),reason=ipadCompatibility(st),bad=!!reason&&reason!=='MKV support is off';")
replace("row.className='source';", "row.className='source';row.setAttribute('data-format',info.format);row.setAttribute('data-saver',nativeBatterySource(st,info)?'yes':'no');")
pattern = r"(label.match(/\b(?:1080p|720p|2160p|480p)\b/i)||[])[0]"
if html.count(pattern) != 2:
    raise ValueError("Expected two quality labels")
html = html.replace(pattern + "||'Source'", "(info.height?info.height+'p':'Source')")
replace_span("row.setAttribute('data-group',", ";row.setAttribute('data-incompatible'",
             "row.setAttribute('data-group',providers.indexOf(a)+'|'+(info.height?info.height+'p':'Other')"
             "+'|'+(info.format?info.format.toUpperCase():'Unknown format'))")
replace("key.split('|')[1]", "key.split('|').slice(1).join(' · ')")
replace("node('strong',[quality,codec,size].filter(Boolean).join(' · '),row)",
        "node('strong',[quality,info.format&&info.format.toUpperCase(),codec,size].filter(Boolean).join(' · '),row)")
replace(").forEach(function(st){if(!/^https:", ").forEach(function(st,providerIndex){if(!/^https:")
replace_span("row.setAttribute('data-score',", ";row.hidden=bad",
             "row.setAttribute('data-score',nativeSourceRank(st,info,a.name||'Streaming source',providerIndex,true)-(bad?5000:0))")
replace("'MP4 · HD · codecs unverified'", "(info.format?info.format.toUpperCase()+' · ':'')+'Codec unverified'")
replace_span("el('play').onclick=function(){var u=el('url').value.trim();",
             ";el('copy').onclick", r"""el('play').onclick=function(){
  var url=el('url').value.trim();
  if(!/^https:\/\//i.test(url)){status('Enter a direct HTTPS media URL');return}
  var info=nativeSource({url:url});
  if(info.format==='mkv'&&!el('nativeMkv').checked){el('playstatus').textContent='Enable MKV support in Playback settings.';return}
  if(playingRecord&&playingRecord.url===url)nativePlay(playingRecord,info,(playingRecord.titleMeta||{}).name||'Video');
  else {
    playingRecord={url:url,started:Date.now(),native:null};
    nativePlay(playingRecord,info,'Video');
  }
}""")
replace("playingRecord.target=resumeAt;playingRecord.awaitResume", "playingRecord.target=resumeAt;playingRecord.automatic=automatic;playingRecord.saverEligible=nativeBatterySource(st,info);playingRecord.awaitResume")
replace("function liteDisableEmbedded() {}", "")
replace("function liteAddEmbeddedSelector(panel, row) {}", "")
replace_span("function liteSampleCurrentAudio(record, time, done) {", "function liteEmbeddedSubtitleOffset(time,track)",
             "function liteSampleCurrentAudio(record, time, done) { return sampleNativeSubtitleAudio(done); }\n\n")
replace("function startLitePlayback(record, source, media) {\n  liteConfigurePlaybackSegments(record,source,media);\n  el('play').click();\n}",
        "function startLitePlayback(record, source, media) { liteConfigurePlaybackSegments(record,source,media);nativePlay(record,nativeSource(source),media.name||media.id); }")
replace("if(!bad&&/^(1080p|720p)$/i.test(quality)&&", "if(!bad&&")
replace("quality:quality,score:(quality.toLowerCase()==='1080p'?1000:0)+Number(row.getAttribute('data-score'))",
        "quality:quality,format:info.format,saverEligible:nativeBatterySource(st,info),score:Number(row.getAttribute('data-score'))")
replace("autoChoices.sort(function(a,b){return b.score-a.score});",
        "var available=autoChoices.filter(function(c){return (c.format!=='mkv'||el('nativeMkv').checked)&&(!nativeSaverEnabled||c.saverEligible)});"
        "if(nativeSaverEnabled&&available.length<autoChoices.length)nativeSaverRejected=true;"
        "if(nativeSaverEnabled&&!available.length){if(pending>0){autoWaiting=true;return}liteShowSources();if(nativeUIKitOnline)nativeUIKitMirrorMenu('sources');return}"
        "available.sort(function(a,b){return b.score-a.score});")
replace("var c=autoChoices.shift();autoCount++;", "var c=available[0];autoChoices.splice(autoChoices.indexOf(c),1);autoCount++;")
replace("liteSourceBatch=null;liteTarget=positionFor(id);", "liteSourceBatch=null;nativeSourceRefresh=null;nativeSourceRetry=null;liteTarget=positionFor(id);")
replace("liteSourceCancel=function(){autoCancelled=true};", "liteSourceCancel=function(){autoCancelled=true};nativeSourceRefresh=refreshRows;nativeSourceRetry=function(){streams(id,false,true)};")

replace("return !row.hidden||row===active", "return (!row.hidden||row===active)&&(!nativeSaverEnabled||row.getAttribute('data-saver')==='yes')")
replace("if(!mirror.children.length)node('p','Waiting for sources…',mirror);", "if(!mirror.children.length){if(nativeSaverEnabled)nativeSaverNotice(mirror);else node('p','Waiting for sources…',mirror)}")
replace("if(custom&&!manual&&!autoStarted", "if(custom&&(!nativeSaverEnabled||pending===0)&&!manual&&!autoStarted")
replace("!autoChoices.length||manual||!el('smartAuto').checked", "!autoChoices.some(function(c){return !nativeSaverEnabled||c.saverEligible})||manual||!el('smartAuto').checked")
replace_span("if(v.error){attempt();return}if(!v.paused&&v.readyState>=2&&!rec.awaitResume)",
             "autoTimer=setTimeout(check,500)}autoTimer",
             "if(rec.native.phase==='failed'){attempt();return}if(rec.native.phase!=='loading')return;")
replace_span("download.onclick=function(){saveDownload(m.name||m.id,st.url);", ";if(m.quickResume&&!chosen",
             """download.hidden=info.format!=='mp4'&&info.format!=='mkv';
download.onclick=function(){
  var meta=m.downloadMeta||m;
  var episode=(meta.videos||[]).filter(function(video){return video.id===id;})[0];
  var payload=nativeDownloadMetadata(m,meta,episode);
  payload.url=st.url;
  payload.format=info.format;
  payload.title=payload.name+(episodeNames[id]?' · '+episodeNames[id]:'');
  payload.item=m.id;
  payload.video=id;
  payload.mediaType=m.type||type;
  payload.provider=a.name||'';
  payload.segments=JSON.stringify(liteRawPlaybackSegments(st,episode,meta)||{});
  payload.owner=nativeOwner;
  nativeSend('add',payload);
  autoCancelled=true;
  if(modal)modal.hidden=true;
  openNativeDownloads();
}""")

def progress_code(start, end, edit):
    first = html.index(start)
    last = html.index(end, first)
    old = html[first:last]
    replace(old, edit(old))


progress_code("function saveLocal()", "el('saveProgress').onclick", lambda s:
    s.replace("!playingRecord||", "!playingRecord||!playingRecord.item||", 1)
     .replace("v.getAttribute('src')!==playingRecord.url||v.readyState<1||v.seeking",
              "!playbackMatches()||(!playingRecord.native&&(v.readyState<1||v.seeking))")
     .replace("v.currentTime", "playbackTime()")
     .replace("v.duration", "playbackDuration()"))
progress_code("function syncProgress(auto,pending)", "v.addEventListener('seeked',saveLocal)", lambda s:
    s.replace("!playingRecord||", "!playingRecord||!playingRecord.item||", 1)
     .replace("v.getAttribute('src')!==playingRecord.url", "!playbackMatches()", 1)
     .replace("!isFinite(v.duration)||v.currentTime<1", "!(playbackDuration()>0)||playbackTime()<1", 1)
     .replace("Math.round(v.currentTime*1000)", "Math.round(playbackTime()*1000)", 1)
     .replace("Math.round(v.duration*1000)", "Math.round(playbackDuration()*1000)", 1))
progress_code("function liteCheckpoint()", "window.addEventListener('online'", lambda s:
    s.replace("v.currentTime", "playbackTime()").replace("v.duration", "playbackDuration()"))
replace("prev.item===m.id&&isFinite(v.duration)&&v.duration>0&&v.currentTime>=v.duration-15",
        "prev.item===m.id&&playbackDuration()>0&&playbackTime()>=playbackDuration()-15")

target = Path(sys.argv[1])
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(html, encoding="utf-8")
