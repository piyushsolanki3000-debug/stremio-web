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
stream_code = source[start:end].replace("el('smartAuto').checked","(m.resumeRequested||el('smartAuto').checked)").replace('el("smartAuto").checked','(m.resumeRequested||el("smartAuto").checked)')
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
path.write_text(source)
