"""Generate the bundled iOS page from the hosted Lite source without modifying it."""
import plistlib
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


replace('</nav><section id="signInPanel"',
        '<button id="nativeDownloadsNav" aria-label="Downloads"><svg viewBox="0 0 24 24" fill="none" '
        'stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 18v3h16v-3"/>'
        '</svg><span>Downloads</span></button></nav><section id="nativeDownloads" hidden>'
        '<button id="nativeDownloadBack">Back</button><h2>Downloads</h2>'
        '<p id="nativeDownloadStatus" role="status"></p><div id="nativeDownloadRows"></div></section>'
        '<section id="signInPanel"')
replace('<button id="login">Sign in</button>',
        '<button id="login">Sign in</button><button id="nativeOfflineNav">Downloads</button>')
replace('<label><input type="checkbox" id="applePreference" checked> Use Apple video player</label>',
        '<label hidden><input type="checkbox" id="applePreference" checked></label>'
        '<label><input type="checkbox" id="nativeMkv" checked> MKV support</label>')
replace('> MP4 · 720p / 1080p</label>', '> Smart compatibility · up to 1080p</label>')
replace_span('<details><summary>Download manager', '</details><label>Preferred provider',
             '<details hidden><summary>Download manager</summary><div id="downloadList"></div>')
version = plistlib.loads((root / 'native/Info.plist').read_bytes())['CFBundleShortVersionString']
replace('Version 145 · Legacy iPad edition', f'Version {version} · Native iPad edition')
replace('</head>', '''<style>
body.liteBoot:after { display:none !important; }
body.liteBoot { overflow:auto !important; }
body > nav #homeSearchToggle { min-height: 56px !important; }
html.nativePlayback, html.nativePlayback body.cleanPlayer,
html.nativePlayback body.cleanPlayer #player,
html.nativePlayback body.cleanPlayer #player #videoWrap.expanded { background:transparent !important; }
html.nativePlayback #video { opacity:0; }
html.nativePlayback #liteNativeFull { display:none !important; }
#nativeLoadingTitle { position:fixed; top:0; right:0; bottom:0; left:0; z-index:9997; background:#000; pointer-events:none; }
#nativeLoadingTitle .nativeLoadingCancel { pointer-events:auto; position:absolute; z-index:1; top:16px; right:16px; }
#nativeLoadingTitle.inPlayer { position:absolute; z-index:2; }
#nativeLoadingTitle .nativeLoadingBackdrop { display:block; width:100%; height:100%; object-fit:cover; object-position:center; }
html.nativePreparing #litePlayerStatus { visibility:hidden!important; }
body.detailView #detail .heroActions.nativeThreeActions > button.heroResume,
body.detailView #detail .heroActions.nativeThreeActions > button.heroTrailer,
body.detailView #detail .heroActions.nativeThreeActions > button.heroDownload {
  flex:1 1 28%!important; min-width:0!important;
  background:#fff!important; color:#000!important;
  border:none!important; border-radius:12px!important; box-shadow:none!important;
  display:flex!important; flex-direction:row!important; align-items:center!important;
  justify-content:center!important; min-height:48px!important; height:auto!important;
  font-size:16px!important; font-weight:700!important; padding:10px 6px!important;
}
body.detailView #detail .heroActions.nativeThreeActions > button.heroDownload {order:-1;}
body.detailView #detail .heroActions.nativeThreeActions > button.heroResume svg,
body.detailView #detail .heroActions.nativeThreeActions > button.heroTrailer svg,
body.detailView #detail .heroActions.nativeThreeActions > button.heroDownload svg {
  display:block!important; width:20px!important; height:20px!important;
  flex:0 0 20px!important; margin:0 8px 0 0!important;
}
.nativeDownloadDialog { position:fixed; top:0; right:0; bottom:0; left:0; z-index:10000; background:rgba(0,0,0,.75); display:flex; align-items:center; justify-content:center; padding:16px; }
.nativeDownloadDialog > div { width:100%; max-width:560px; max-height:85vh; overflow:auto; -webkit-overflow-scrolling:touch; background:#000; padding:16px; border-radius:12px; }
.nativeDownloadDialog button { margin:4px; }
.nativeDownloadDialog .nativeDownloadSource { display:flex; justify-content:space-between; align-items:center; text-align:left; width:calc(100% - 8px); }
.nativeDownloadDialog .nativeDownloadSize { flex:none; margin-left:12px; color:#ddd; font-variant-numeric:tabular-nums; }
#nativeDownloads { max-width: 850px; margin: 16px auto; }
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
replace("name:m.name,resumeVideo:m.state.video_id,quickResume:true", "name:m.name,poster:m.poster,loadingBackdrop:im.naturalWidth>im.naturalHeight?im.src:'',resumeVideo:m.state.video_id,quickResume:true")
replace("resumeAt=0;show('detail');var d=el('detail');", "resumeAt=0;show('detail');if(m.quickResume&&el('smartAuto').checked)nativeLoadingArtwork(m,false);var d=el('detail');")
replace("function show(id){closeCwPopup();", "function show(id){if(id!=='player')hideNativeLoadingArtwork();closeCwPopup();")
replace("liteEnter(m,episodeNames[id]||'');el('litePlayerStatus').textContent='Finding playable sources…';",
        "liteEnter(m,episodeNames[id]||'');if(!manual&&el('smartAuto').checked)nativeLoadingArtwork(m,true);el('litePlayerStatus').textContent='Finding playable sources…';")
replace("var meta=r.meta||{};preview.textContent='';", "var meta=r.meta||{};m.poster=meta.poster||m.poster;m.background=meta.background||m.background;m.downloadMeta=meta;preview.textContent='';")
replace("art.src=candidate.src;art.hidden=false", "art.src=candidate.src;art.hidden=false;m.loadingBackdrop=candidate.src")
replace("if(e){node('p','Full metadata unavailable;", "if(e){hideNativeLoadingArtwork();node('p','Full metadata unavailable;")
replace("fallback.onclick=function(){streams(m.resumeVideo)}}return", "fallback.onclick=function(){streams(m.resumeVideo)};if(m.quickResume&&el('smartAuto').checked)fallback.click()}return")
replace("el('litePlayerStatus').textContent='Choose a source';liteShowSources()", "hideNativeLoadingArtwork();el('litePlayerStatus').textContent='Choose a source';liteShowSources()")
replace("if(custom)el('litePlayerStatus').textContent='Choose another source'", "hideNativeLoadingArtwork();if(custom)el('litePlayerStatus').textContent='Choose another source'")
replace("if(!pending&&custom)el('litePlayerStatus').textContent='No compatible add-ons found'", "if(!pending&&custom){hideNativeLoadingArtwork();el('litePlayerStatus').textContent='No compatible add-ons found'}")
replace("el('liteSources').onclick=function(){if(liteSourceCancel)", "el('liteSources').onclick=function(){hideNativeLoadingArtwork();if(liteSourceCancel)")
replace("if(m.quickResume&&el('smartAuto').checked)play.click()", "nativeDownloadAction(actions,m,m);if(m.quickResume&&el('smartAuto').checked)play.click()")
replace("renderRelated(m,meta,d);}})}el('add').onclick", "renderRelated(m,meta,d);}if(el('player').hidden)hideNativeLoadingArtwork();})}el('add').onclick")
replace("var saved=videos.filter(function(v){return v.id===m.resumeVideo})[0];",
        """nativeDownloadAction(actions,m,meta,function(){
  var targets=seasonTargets();
  var current=(targets.indexOf(activeVideo)>=0&&activeVideo)||(targets.indexOf(m.resumeVideo)>=0&&m.resumeVideo)||
    targets.filter(function(id){return !history[id]})[0]||targets[0];
  function episode(id){return {id:id,label:episodeNames[id]||id};}
  return {current:current&&episode(current),historyError:historyError,
          unwatched:historyError?[]:targets.filter(function(id){return !history[id]}).map(episode)};
});var saved=videos.filter(function(v){return v.id===m.resumeVideo})[0];""")
replace("function applePreferred(){return el('applePreference').checked}", "function applePreferred(){return false}")
replace("function applePreferred(){return false}", "bindNativeVideo();function applePreferred(){return false}")
replace("if(custom&&!fresh){saveLocal();v.pause();",
        "if(custom&&!fresh){saveLocal();closeNativePlayback();v.pause();")
replace("function startSource(automatic){loadSubtitleSources(m.type||type,id,st);",
        "function startSource(automatic){if(info.format==='mkv'&&!el('nativeMkv').checked)return;loadSubtitleSources(m.type||type,id,st);closeNativePlayback();nativeLoadingArtwork(m,true);")
replace("el('backPlayer').onclick=function(){saveLocal();el('video').pause();exitExpanded();show('detail');var batch=el('detail').querySelector('.streamBatch');if(batch){var popup=el('detail').querySelector('.sourceModal');if(popup)popup.hidden=false;else batch.scrollIntoView()}}",
        "el('backPlayer').onclick=function(){saveLocal();syncProgress(true);closeNativePlayback();liteClosePanel();exitExpanded();show(playingRecord&&playingRecord.offline?'nativeDownloads':'detail')}")
replace("el('retrySources').onclick=function(){el('backPlayer').click()}", "el('retrySources').onclick=function(){el('liteSources').click()}")
replace("liteClosePanel();row.querySelector('button').click()}});",
        """liteClosePanel();row.querySelector('button').click()};
var download=row.querySelector('.sourceDownload');
if(download&&!download.hidden){
  node('button','Download · '+row.querySelector('strong').textContent,g).onclick=function(){
    saveLocal();closeNativePlayback();liteClosePanel();download.click();
  };
}});""")
replace("var ok=!el('compat').checked||rows[i].getAttribute('data-incompatible')!=='yes';",
        "var ok=(el('nativeMkv').checked||rows[i].getAttribute('data-format')!=='mkv')&&"
        "(!el('compat').checked||rows[i].getAttribute('data-incompatible')!=='yes');")
replace('No MP4 720p / 1080p sources identified.', 'No compatible sources up to 1080p.')
replace("var reason=ipadCompatibility(st),bad=!!reason;",
        "var info=nativeSource(st),reason=ipadCompatibility(st),bad=!!reason&&reason!=='MKV support is off';")
replace("row.className='source';", "row.className='source';row.setAttribute('data-format',info.format);")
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
             "row.setAttribute('data-score',nativeSourceRank(st,info,a.name||'Streaming source',providerIndex)-(bad?5000:0))")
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
replace("playingRecord.target=resumeAt;playingRecord.awaitResume", "playingRecord.target=resumeAt;playingRecord.automatic=automatic;playingRecord.awaitResume")
replace_span("el('play').click();if(!custom&&playingRecord.awaitResume)",
             "}if(!bad&&/^(1080p|720p)$/i.test(quality)",
             "nativePlay(playingRecord,info,m.name||m.id);")
replace("if(!bad&&/^(1080p|720p)$/i.test(quality)&&", "if(!bad&&")
replace("quality:quality,score:(quality.toLowerCase()==='1080p'?1000:0)+Number(row.getAttribute('data-score'))",
        "quality:quality,format:info.format,score:Number(row.getAttribute('data-score'))")
replace("autoChoices.sort(function(a,b){return b.score-a.score});",
        "autoChoices=autoChoices.filter(function(c){return c.format!=='mkv'||el('nativeMkv').checked});"
        "autoChoices.sort(function(a,b){return b.score-a.score});")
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
     .replace("v.currentTime", "playbackTime()"))
progress_code("function syncProgress(auto)", "v.addEventListener('seeked',saveLocal)", lambda s:
    s.replace("!playingRecord||", "!playingRecord||!playingRecord.item||", 1)
     .replace("v.getAttribute('src')!==playingRecord.url", "!playbackMatches()", 1)
     .replace("!isFinite(v.duration)||v.currentTime<1", "!(playbackDuration()>0)||playbackTime()<1", 1)
     .replace("Math.round(v.currentTime*1000),duration=Math.round(v.duration*1000)",
              "Math.round(playbackTime()*1000),duration=Math.round(playbackDuration()*1000)", 1))
replace("prev.item===m.id&&isFinite(v.duration)&&v.duration>0&&v.currentTime>=v.duration-15",
        "prev.item===m.id&&playbackDuration()>0&&playbackTime()>=playbackDuration()-15")

target = Path(sys.argv[1])
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(html, encoding="utf-8")
