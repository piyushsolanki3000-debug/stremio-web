"""Adapt the bundled Build 58 interface for desktop without editing its source."""
from pathlib import Path
import sys

path = Path(sys.argv[1])
source = path.read_text()


def change(old, new):
    global source
    if source.count(old) != 1:
        raise ValueError(f"Desktop shell marker changed: {old[:85]}")
    source = source.replace(old, new)


for restriction in ("  if (source.height > 1080) return 'Above 1080p';",
                    "  if (source.unsupported) return 'Unsupported video codec or profile';"):
    change(restriction, "")

# Validate the stored media identity before entering native preflight. Movies
# always use their catalog ID. A series needs its saved video ID.
change("function liteContinueLabel(item){", """function macContinueWatching(item,artwork,restart){
  var state=item.state||{}, catalog=String(item._id||''), video=String(state.video_id||'');
  if(!catalog||!['movie','series'].includes(item.type))return;
  var media={id:catalog,type:item.type,name:item.name,poster:item.poster,
    loadingBackdrop:artwork||'',restart:!!restart};
  if(item.type==='movie')media.resumeVideo=catalog;
  else if(video&&video!==catalog)media.resumeVideo=video;
  media.quickResume=!!media.resumeVideo;
  media.resumeRequested=true;
  detail(media);
}
function liteContinueLabel(item){""")
change("detail({id:m._id,type:m.type,name:m.name,poster:m.poster,loadingBackdrop:im.naturalWidth>im.naturalHeight?im.src:'',resumeVideo:m.state.video_id,quickResume:true})",
       "macContinueWatching(m,im.naturalWidth>im.naturalHeight?im.src:'',false)")
change("detail({id:m._id,type:m.type,name:m.name,poster:m.poster,resumeVideo:m.state.video_id,quickResume:true,restart:true})",
       "macContinueWatching(m,'',true)")
change("detail({id:m._id,type:m.type,name:m.name,poster:m.poster,resumeVideo:st.video_id,quickResume:true})",
       "macContinueWatching(m,'',false)")
# A title opened explicitly to resume uses the existing ranked source loop even
# when automatic playback is disabled for ordinary detail pages.
change("var quickStart=!!(m.quickResume&&el('smartAuto').checked&&!applePreferred()&&",
       "var quickStart=!!(m.quickResume&&(m.resumeRequested||el('smartAuto').checked)&&!applePreferred()&&")
start = source.index("function streams(id,fresh,manual)")
end = source.index("if(quickStart){", start)
stream_code = source[start:end].replace("function streams(id,fresh,manual)", "function streams(id,fresh,manual,episodeAutoplay)")
stream_code = stream_code.replace("el('smartAuto').checked","(episodeAutoplay||m.resumeRequested||el('smartAuto').checked)").replace('el("smartAuto").checked','(episodeAutoplay||m.resumeRequested||el("smartAuto").checked)')
# The preflight overlay cannot see errors on the hidden browsing page. Offer
# a native source panel with retry even if the first search produced no rows.
stream_code = stream_code.replace("el('litePlayerStatus').textContent='Choose a source';",
    "el('litePlayerStatus').textContent=autoChoices.length?'Choose a source':'No playable source found. Search again or select a source.';")
source = source[:start] + stream_code + source[end:]
change("if(!mirror.children.length){if(nativeSaverEnabled)nativeSaverNotice(mirror);else node('p','Waiting for sources…',mirror)}",
       """if(!mirror.children.length){
  if(nativeSaverEnabled)nativeSaverNotice(mirror);
  else {
    node('p','No playable sources listed yet.',mirror);
    if(nativeSourceRetry)node('button','Search again',mirror).onclick=nativeSourceRetry;
  }
}""")
# The desktop panel can be opened while episode metadata is still loading.
change("  if(!ctx||!rec||ctx.item!==rec.item)return;\n  var list=ctx.videos,keys=[],history={};", """  if(!rec||rec.mediaType!=='series')return;
  if(!ctx||ctx.item!==rec.item||!Array.isArray(ctx.videos)||!ctx.videos.some(validEpisode)){
    var empty=[];
    nativeUIKitRow(empty,ctx&&ctx.item===rec.item?'No episodes are available.':'Episode information is still loading.',null,null,null,'message');
    nativeUIKitRow(empty,'Check again',function(){nativeUIKitEpisodes()});
    nativeUIKitSendMenu({title:'Episodes',page:'episodes',rows:empty});
    return;
  }
  function validEpisode(ep){return ep&&typeof ep.id==='string'&&ep.id.length>0}
  var list=ctx.videos.filter(validEpisode),keys=[],history={};""")
change("  if(season==null)season=current&&current.season!=null?String(current.season):keys[0];",
       "  if(keys.indexOf(season)<0)season=current?String(current.season==null?'Other':current.season):keys[0];")
change("percent?' · '+percent+'% watched':released?'':' · Upcoming'",
       "percent>=100?' · Watched':percent?' · '+percent+'% watched':released?' · Unwatched':' · Upcoming'")

change("  plus.onclick=function(){updateDelay(0.5)};", """  plus.onclick=function(){updateDelay(0.5)};
  var resetDelay=node('button','Reset delay',delayRow);
  resetDelay.id='macResetSubtitleDelay';
  resetDelay.onclick=function(){updateDelay(-(Number(el('subDelay').value)||0))};""")
change("    step('liteSubtitleDelayReadout','Subtitle delay');", """    step('liteSubtitleDelayReadout','Subtitle delay');
    nativeUIKitRow(rows,'Reset delay',function(){el('macResetSubtitleDelay').click();draw()});""")
change("    ['subtitleStatus','liteAutoSyncStatus'].forEach(function(id){",
       "    ['liteAutoSyncStatus'].forEach(function(id){")
change("meta:meta,play:function(id){saveLocal();show('detail');streams(id,false,false)}",
       "meta:meta,play:function(id,episodeAutoplay){saveLocal();show('detail');streams(id,false,false,episodeAutoplay)}")
change("if(ep.id!==rec.video)ctx.play(ep.id);", """if(ep.id!==rec.video){
          if(!rec.native.seekPending){
            nativeUIKitRememberResume(rec,rec.native.time,rec.native.duration);
            if(el('autoSync').checked)syncProgress(true);
          }
          ctx.play(ep.id,true);
        }""")
change("window.liteNativePlayback = function(token, event, time, duration, sequence) {",
       Path("macos/progression.js").read_text()+"\nwindow.liteNativePlayback = function(token, event, time, duration, sequence) {")
change("  state.time = time;\n  state.duration = duration;\n  if (event === 'ready') {", """  state.time = time;
  state.duration = duration;
  if(event==='ended'&&!rec.offline){
    if(state.phase==='ready')macNativeProgression(rec,'ended');
    return;
  }
  if (event === 'ready') {""")
change("    if(nativeUIKitOnline){liteUpdateSkip();if(cues.length){liteRunAutoSync(false);nativeUIKitCaptions()}}",
       "    if(nativeUIKitOnline){if(rec.offline)liteUpdateSkip();if(cues.length){liteRunAutoSync(false);nativeUIKitCaptions()}}")
change("  }else if(action==='episodes'){", """  }else if(!rec.offline&&['credits','skip-credits','play-next','cancel'].includes(action)){
    macNativeProgression(rec,action);
  }else if(action==='episodes'){""")
change("  }else if(action==='dismissMenu'){\n    nativeUIKitStopMenu();liteClosePanel();",
       """  }else if(action==='dismissMenu'){
    if(nativeUIKitMenuType==='mac-watch-next'){rec.macWatchCancelled=true;rec.macWatchShown=false}
    nativeUIKitStopMenu();liteClosePanel();""")
change("    record.catalogSegments=markers;nativeUIKitConfigure();\n    liteUpdateSkip();",
       "    record.catalogSegments=markers;\n    if(record.native&&nativeUIKitOnline)nativeUIKitConfigure();else liteUpdateSkip();")
change("function saveLocal(){if(!playingRecord||!playingRecord.item||playingRecord.completionQueued||playingRecord.awaitResume",
       "function saveLocal(){if(!playingRecord||!playingRecord.item||playingRecord.macComplete||playingRecord.completionQueued||playingRecord.awaitResume")
change("if(!pending&&(!auth||!playingRecord||!playingRecord.item||playingRecord.completionQueued",
       "if(!pending&&(!auth||!playingRecord||!playingRecord.item||playingRecord.macComplete||playingRecord.completionQueued")
change("||rec.awaitResume||time<1||duration<=0)return;", "||rec.awaitResume||rec.macComplete||time<1||duration<=0)return;")
change("series:rec.mediaType==='series'&&!rec.offline, offline:!!rec.offline, hasNext:!!next,",
       "series:rec.mediaType==='series'&&!rec.offline, offline:!!rec.offline, hasNext:!!next, autoNext:el('autoNext').checked,")
change("  }else if(action==='episodes'){", """  }else if(action==='toggleAutoNext'){
    el('autoNext').click();
    nativeUIKitConfigure();
  }else if(action==='episodes'){""")
change("var liteOpenTrailerPopup=null;", Path("macos/trailer-routing.js").read_text())
start = source.index("function liteDiscoverTrailer(key,title,trigger){")
end = source.index("function discoverWeekStart(date){", start)
source = source[:start] + """function liteDiscoverTrailer(key,title){
  var id=macYouTubeID(key);
  if(id)nativeSend('macTrailer',{video:id,title:title||'Video'});
}

""" + source[end:]
start = source.index("function liteTitleTrailer(meta){")
end = source.index("function renderExtras(", start)
source = source[:start] + """function liteTitleTrailer(meta){
  var trailers=(Array.isArray(meta.trailers)?meta.trailers:[]).concat(Array.isArray(meta.trailerStreams)?meta.trailerStreams:[]);
  for(var i=0;i<trailers.length;i++){
    var id=macYouTubeID(trailers[i]);
    if(id)return id;
  }
  return '';
}
""" + source[end:]
start = source.index("      card.onclick=function(){\n        if(v.titleTrailer){liteDiscoverTrailer")
end = source.index("    });", start)
source = source[:start] + "      card.onclick=function(){liteDiscoverTrailer(v.key,v.name||meta.name||m.name,card)};\n" + source[end:]
path.write_text(source)
