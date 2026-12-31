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
            CFBundleShortVersionString=manifest["version"], CFBundleVersion=settings.get("build",manifest["build"]))
plist.write_bytes(plistlib.dumps(info))
shell = resources / "Lite/index.html"
html = shell.read_text()
# A manual track selection owns the rest of this playback occurrence.
html = html.replace("    liteStopAutoSync();\n    tracks[index].enabled=true;",
    "    liteStopAutoSync();\n    if(playingRecord)playingRecord.pixaAudioSelected=true;\n    tracks[index].enabled=true;",1)
source_priority = Path("pixa-source-priority.js").read_text().replace("__PIXA_PLATFORM__", platform)
source_priority += "\n" + Path("pixa-source-clarity.js").read_text()
html = html.replace("var saved=piProfile;", source_priority + "\nvar saved=piProfile;", 1)
# Keep the full episode label for accessibility while fitting the title actions.
if platform == "iphone":
    hero_label = "node('span',label,b);b.setAttribute('aria-label',label)"
    assert html.count(hero_label) == 1
    html = html.replace(hero_label, r"""var compact=/^Resume S\d+ E\d+\b/.test(label);
    b.classList.toggle('pixaCompactEpisodeResume',compact);
    node('span',compact?'Resume':label,b);b.setAttribute('aria-label',label)""",1)
# Load the pinned IntroDB catalogue through the native data bridge. The
# WebKit shell receives one requested episode, never a whole shard.
segment_path = resources / "Lite/segments"
segment_path.mkdir(parents=True, exist_ok=True)
catalogue = Path("lite/segments")
for shard in sorted(catalogue.glob("[0-9][0-9].json")):
    (segment_path / shard.name).write_bytes(shard.read_bytes())
assert len(list(segment_path.glob("[0-9][0-9].json"))) == 100
for name in ("README.md", "manifest.json"):
    (segment_path / name).write_bytes((catalogue / name).read_bytes())
start = html.index("var liteCatalogSegments=Object.create(null);")
end = html.index("function litePlaybackSegments(", start)
# Retain the platform's existing native player reconfiguration callback.
original = html[start:end]
before_request = original.index("  var prefix=")
original = original[:before_request] + """  piData('playbackSegments',video,function(error,markers){
    if(error)return;
    if(Object.keys(liteCatalogSegments).length>=64)
      delete liteCatalogSegments[Object.keys(liteCatalogSegments)[0]];
    liteCatalogSegments[video]=markers;
    apply(markers);
  });
}

"""
original = original.replace("var shard=item.slice(-2), cached=liteCatalogSegments[shard];",
                            "var cached=liteCatalogSegments[video];")
original = original.replace("function apply(rows){", "function apply(markers){")
original = original.replace("    var markers=rows&&rows[video];\n", "")
original = original.replace("if(cached){apply(cached);return}", "if(cached!==undefined){apply(cached);return}")
original = original.replace("function liteLoadCatalogSegments(record)", "function liteLoadCatalogSegments(record,media)")
a = original.index("  var item=record.item;")
b = original.index("  var cached=", a)
original = original[:a] + """  var meta=media&&media.litePlaybackMeta||media||{};
  var item=[record.item,meta.episodeIdentity,meta.imdb_id].find(function(id){return /^tt[0-9]{7,}$/.test(id||'');});
  if(!item)return;
  var video=item;
  if(record.mediaType==='series'){
    var key=String(record.video||'');
    if(key.indexOf(record.item+':')!==0)return;
    var episode=/^:[0-9]+:[0-9]+$/.exec(key.slice(record.item.length));
    if(!episode)return;
    video+=episode[0];
  }else if(record.mediaType!=='movie')return;
""" + original[b:]
html = html[:start] + original + html[end:]
html = html.replace("liteLoadCatalogSegments(record);", "liteLoadCatalogSegments(record,media);",1)
offline = "  rec.account = auth;\n};\n\nfunction nativeDownloadMetadata"
assert offline in html
html = html.replace(offline, "  rec.account = auth;\n  liteLoadCatalogSegments(rec);\n};\n\nfunction nativeDownloadMetadata",1)

# Attach the optional check-in only after playback callbacks and settings exist.
html = html.replace("var saved=piProfile;", Path("pixa-playback-checkin.js").read_text() + "\nvar saved=piProfile;", 1)
html = html.replace("event === 'closed' && liteAtCredits(rec,time,duration)",
                    "event === 'closed' && !rec.pixaCheckInExpired && liteAtCredits(rec,time,duration)")
# Remove the legacy OAuth/scrobbling script while retaining the shared artwork setup.
legacy = html.index("(function(){\nvar client=")
start = html.index("})();", html.index("restoreSyncPrefs();setTimeout", legacy))
html = html[:legacy] + html[start + len("})();"):]
# The local data adapter supplies api() before startup. Remove its legacy transport
# and credential submission code from independent packages.
account = html.index("function api(path,body,cb)")
account_end = html.index("function renderAccountAddons()", account)
html = html[:account] + ("function api(path,body,cb){cb(new Error('Personal data is still opening.'));}"
    "function account(text){el('accountstatus').textContent=text;}") + html[account_end:]
# Independent metadata is provided by TMDB and explicitly configured add-ons.
catalog = html.index("['movie','series'].forEach(function(t){['top','imdbRating']")
catalog_end = html.index("addons.forEach(", catalog)
html = html[:catalog] + html[catalog_end:]
fallback = html.index("if(search){c={c:{id:'top',type:type}")
fallback_end = html.index("else if(genre)", fallback)
html = html[:fallback] + """if(search){
  catalogBusy=false;
  if(!tmdbKey()){status('Add a TMDB key in Settings to search titles.');return;}
  var kind=type==='series'?'tv':'movie';
  browseTmdbRows('search/'+kind+'?query='+encodeURIComponent(search),kind,el('serviceResults'));
  return;
}""" + html[fallback_end:]
html = html.replace("urls=[base+tail,'https://cinemeta-live.strem.io'+tail]", "urls=[]",1)
html = html.replace("var base='https://v3-cinemeta.strem.io',type=", "var type=",1)
resume_offers = "  if(id==='homePanel'&&liteHomeBuildPending)buildHome();"
assert resume_offers in html
html = html.replace(resume_offers, resume_offers + "\n  if(id!=='player')pixaDrainOffers();",1)
progress_start = html.index("function syncProgress(")
progress_end = html.index("el('cloudProgress').onclick", progress_start)
progress = html[progress_start:progress_end]
assert "ids:[],all:true" in progress and "libraryItems=list.filter" in progress
if not settings.get("playbackBaseline"):
    progress = progress.replace("ids:[],all:true", "onlyTitle:rec.item",1)
    progress = progress.replace("libraryItems=list.filter", "libraryItems=libraryItems.filter",1)
progress = progress.replace("Save current position to your Stremio account?", "Save current playback position?")
html = html[:progress_start] + progress + html[progress_end:]
html = html.replace("with_watch_monetization_types=flatrate%7Cfree%7Cads","with_watch_monetization_types=flatrate")
# These legacy queries are bundled into native apps only.
html = html.replace("watch_region=IN&", "watch_region='+pixaRegion()+'&")
html = html.replace("JustWatch via TMDB · India", "JustWatch via TMDB · '+pixaRegion()+'")
html = html.replace("movie?region=IN&", "movie?region='+pixaSetting('releaseRegion',pixaRegion())+'&")
# The independently fetched provider page now owns discovery provider navigation.
html = re.sub(r"if\(tmdbKey\(\)\)\{\n  var group=node\('optgroup','',pick\);\n  group.label='Streaming services · India';.*?\n\}", "", html, count=1, flags=re.S)

html = html.replace("!title.poster_path||!title.title", "!title.poster_path||!title.title||!pixaDiscovery.eligible(title.original_language,pixaPolicy().languages,pixaPolicy().unknown)")
html = html.replace("cacheKey='liteDiscoverWeeklyPicks'", "cacheKey='pixaWeeklyPicks:'+pixaPolicy().languages.join(',')+':'+pixaPolicy().unknown")
if platform == "ipad":
    html = html.replace("resumeVideo:row.state.video_id,quickResume:true", "resumeVideo:row.state.video_id,quickResume:false")

html = re.sub(r"Version 0\.\d+\.\d+ · Project Independence · [^<]{1,70}(?=</small>)",
              f"Version {manifest['version']} · Dynamic Personalisation & Experience · Build 7", html)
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
    playingRecord.pixaPriorityCheckpoint=true;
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
if platform != "mac":
    diagnostics = """
var pixaCacheCard=piSettingsCard('Artwork Cache'),pixaCacheStatus=node('p','',pixaCacheCard);
var pixaWarmHits=0,pixaPriorThumbnail=piThumbnail;
piThumbnail=function(url,done){
  if(piWarmPosters.has(url))pixaWarmHits++;
  pixaPriorThumbnail(url,done);
};
function pixaArtworkStatus(){
  return piNativeAsync('artworkStats',null).then(function(stats){
    pixaCacheStatus.textContent='Memory hits: '+pixaWarmHits+' · Disk hits: '+stats.diskHits+
      ' · Downloads: '+stats.downloads+' · Disk: '+(stats.bytes/1048576).toFixed(1)+
      ' MB · Average native loading: '+stats.averageMs+' ms';
  }).catch(function(){pixaCacheStatus.textContent='Artwork cache status unavailable.';});
}
pixaCacheCard.piRender=pixaArtworkStatus;
piButton(pixaCacheCard,'Clear Artwork Cache',function(){
  piNativeAsync('artworkClear',null).then(function(){
    piWarmPosters.clear();piWarmPostersSize=0;pixaWarmHits=0;pixaArtworkStatus();
  }).catch(function(){pixaCacheStatus.textContent='Could not clear artwork.';});
});
"""
    assert html.count("var saved=piProfile;") == 1
    html = html.replace("var saved=piProfile;", diagnostics + "\nvar saved=piProfile;")
else:
    html = html.replace("window.piMacForeground=function(){piCloudSchedule();};",
                        "window.piMacForeground=function(){piCloudSchedule(true);};")
about = """var pixaAbout=piSettingsCard('About Pixa');
node('p','Your Personal Media Hub',pixaAbout);
node('p','Version 0.7.1 · Dynamic Personalisation & Experience · Build 7',pixaAbout);
"""
assert html.count("var saved=piProfile;") == 1
html = html.replace("var saved=piProfile;", about + "var saved=piProfile;")
shell.write_text(html)
shell.write_text(shell.read_text().replace("</head>", """<style>
#libPanel #libraryresults.pixaLibraryDashboardHidden{display:none!important}
#libPanel .piPhoneLibraryContinue,#libPanel .piMacContinue{
  display:flex!important;flex-wrap:nowrap!important;overflow-x:auto;overflow-y:hidden;
  justify-content:flex-start;
}
#libPanel .piPhoneLibraryContinue>div,#libPanel .piMacContinue>div{flex:none;}
#discover .piPosterGrid>.piMediaCard{max-width:100%;}
.pixaRecommendationControls button,#pixaCalendar button{margin:4px;}
.pixaRecommendationControls{clear:both;}
</style></head>"""))
if platform == "mac":
    html = shell.read_text()
    bridge = generated / "PIStore.m"
    store = bridge.read_text()
    restore = '            else if ([action isEqual:@"libraryPut"] || [action isEqual:@"libraryRestore"]) {'
    assert store.count(restore) == 1
    bridge.write_text(store.replace(restore, Path("mac-reconcile-store.inc").read_text() + restore))
    html = html.replace("meta.id=m.id;", "meta.id=m.id;meta.episodeIdentity=data.external_ids&&data.external_ids.imdb_id;", 1)
    html = html.replace("  if(Array.isArray(raw.piHistory)){", """  if(raw.piInferredEpisodes&&typeof raw.piInferredEpisodes==='object'){
    item.piInferredEpisodes={};
    Object.keys(raw.piInferredEpisodes).filter(piIdentifier).slice(0,1500).forEach(function(id){
      if(raw.piInferredEpisodes[id]&&(!item.piEpisodes||item.piEpisodes[id]!==false))item.piInferredEpisodes[id]=true;
    });
  }
  if(Array.isArray(raw.piHistory)){""", 1)
    html = html.replace("'piHistory','piEpisodes','piLikedAt'", "'piHistory','piEpisodes','piInferredEpisodes','piLikedAt'", 1)
    html = html.replace("if(on)map[id]=true;else delete map[id]", """if(on)map[id]=true;else delete map[id];
      item.piEpisodes=Object.assign({},item.piEpisodes);item.piEpisodes[id]=on;
      if(item.piInferredEpisodes)delete item.piInferredEpisodes[id]""", 1)
if platform in ("mac", "ipad", "iphone"):
    begin = html.index("  function feed(section,path,process,empty){")
    end = html.index("  function enrich(rows,lookup,done)", begin)
    feed = html[begin:end]
    feed = feed.replace("var page=1, shown=0", "var page=1, busy=false, finished=false, retry=false, shown=0")
    feed = feed.replace("      more.disabled=true;", "      if(busy||finished||!fresh()||!rail.isConnected)return;\n      busy=true;retry=false;more.disabled=true;")
    feed = feed.replace("          more.hidden=false;", "          busy=false;retry=true;more.hidden=false;")
    feed = feed.replace("if(!title.id||title.adult||seen[id])", "if(!title.id||title.adult||seen[id]||!pixaDiscovery.eligible(title.original_language,pixaPolicy().languages,pixaPolicy().unknown))")
    start = feed.index("          if(page>1")
    stop = feed.index("          more.disabled=false;", start)
    feed = feed[:start] + """          shown+=count;
          finished=page>=Math.min(Number(data.total_pages)||1,500);
          busy=false;more.hidden=true;
""" + feed[stop:]
    feed = feed.replace("more.hidden?(shown?'':empty)", "finished?(shown?'':empty)")
    feed = feed.replace("          page++;", "          page++;\n          if(!finished&&rail.scrollWidth<=rail.clientWidth&&rail.clientWidth>0)setTimeout(load,0);")
    feed = feed.replace("    more.onclick=load;", """    more.onclick=load;
    more.textContent='Retry';
    rail.addEventListener('scroll',function(){
      if(!retry&&rail.scrollWidth-rail.scrollLeft-rail.clientWidth<180)load();
    },{passive:true});""")
    html = html[:begin] + feed + html[end:]
if platform == "mac":
    html = html.replace("status.textContent='Search unavailable. Change the query to retry.';return",
        "status.textContent=e.message;var retry=piButton(out,'Retry search',function(){retry.remove();status.textContent='Searching…';append();});retry.className='pixaExplore';return")
    html = html.replace("if(err||!x||!x.imdb_id){status.textContent='No Stremio title identifier available';return}",
        "if(err||!x||!x.imdb_id){detail(piTitle(t,kind));return}")
    (resources / "Lite/PixaMacIcon.png").write_bytes(Path("native/AppIcon.png").read_bytes())
    html = html.replace('<span>◆</span> Pixa', '<img src="PixaMacIcon.png" alt="" width="22" height="22"> Pixa')
    html = html.replace("node('p','Your Personal Media Hub',pixaAbout);",
                        "var pixaAboutIcon=node('img','',pixaAbout);pixaAboutIcon.src='PixaMacIcon.png';pixaAboutIcon.alt='Pixa';pixaAboutIcon.width=64;node('p','Your Personal Media Hub',pixaAbout);")
    html = re.sub(r"var defaultOrder=\['Popular Movies'.*?'Personalised Picks'\];",
                  "var defaultOrder=['Recommended Movies','Recommended TV Shows','Personalised Picks','Streaming Services','Dynamic personalised collections','Watched Movies','Watched TV Shows'];", html, count=1, flags=re.S)
    html = html.replace("name:media.title,type:event.show?'series':'movie',_mtime:",
        "name:media.title,type:event.show?'series':'movie',piTMDB:Number.isInteger(media.ids.tmdb)?media.ids.tmdb:null,_mtime:")
if platform in ("mac", "ipad", "iphone"):
    # The Mac shell reuses the original release feeds and Continue Watching renderer.
    marker = "var out=el('continueList');var items=libraryItems.filter(function(m){return m.type!=='other'&&(!m.removed||m.temp)&&m.state&&m.state.timeOffset>0})"
    expanded_marker = marker.replace("el('continueList');", "el('cwVertical');out.textContent='';")
    for resume_marker in (marker, expanded_marker):
        assert html.count(resume_marker) == 1
        html = html.replace(resume_marker, resume_marker.replace("return m.type", "return (pixaHomeMode()==='all'||piKind(m)===pixaHomeMode())&&m.type"))
    start = html.index("function loadDiscoverHighlights()")
    end = html.index("el('searchToggle').onclick", start)
    highlights = html[start:end]
    highlights = highlights.replace("var key=tmdbKey()", "var mode=pixaHomeMode(), key=tmdbKey()", 1)
    # The same catalogue key can be used in different media modes.
    highlights = highlights.replace("week===discoverFeedWeek&&", "mode===loadDiscoverHighlights.mode&&week===discoverFeedWeek&&",1)
    highlights = highlights.replace("  discoverFeedKey=key;", "  loadDiscoverHighlights.mode=mode;\n  discoverFeedKey=key;",1)
    highlights = highlights.replace("!el('discover').hidden", "!el('homePanel').hidden")
    highlights = highlights.replace("generation!==discoverFeedGeneration", "mode!==pixaHomeMode()||generation!==discoverFeedGeneration")
    highlights = highlights.replace("    section.hidden=!key;", """    section.hidden=!key||(mode==='tv'&&(section===movies||section===weeklyPicks))||
      (mode==='movie'&&section===episodes)||section===recommendedMovies||section===recommendedTV;""")
    highlights = highlights.replace("  loadWeeklyPicks();", "  weeklyPicks.hidden=true;")
    highlights = highlights.replace("  feed(movies,", "  if(!movies.hidden)feed(movies,")
    highlights = highlights.replace("  feed(episodes,", "  if(!episodes.hidden)feed(episodes,")
    highlights = highlights.replace("'trending/all/week'", "'trending/'+mode+'/week'")
    highlights = highlights.replace("enrich(rows.filter(function(title){return ['movie','tv'].indexOf(title.media_type)>=0})",
        "enrich(rows.map(function(title){if(mode!=='all')title.media_type=mode;return title;}).filter(function(title){return ['movie','tv'].indexOf(title.media_type)>=0})")
    highlights = highlights.replace("!fresh()||el('discover').hidden", "!fresh()||el('homePanel').hidden")
    highlights = highlights.replace("  piDiscoverRecommendations();", "")
    highlights = highlights.replace("    load();\n  }", "    pixaMacPresentation.lazy(rail,load);\n  }")
    highlights = highlights.replace("          page++;", "          if(finished&&!shown)section.hidden=true;\n          page++;")
    html = html[:start] + highlights + html[end:]
    html = html.replace("discover:'discoverNav'", "discover:'homeNav'")
    html = re.sub(r"#discover (?=(?:#discover(?:Episodes|Trailers) |\.discover(?:Shelf|Rail|Card|Art|Wide|PlayGlyph|Title|Meta|Status)))", "#discoverHighlights ", html)
    start = html.index("function pixaCalendar(){")
    end = html.index("\nfunction ", start + 1)
    calendar = html[start:end]
    calendar = calendar.replace("!row.removed&&!row.temp;}).slice(0,24)", """(!row.removed&&!row.temp)||row.piLiked||(row.state&&row.state.timeOffset>0)||
     (row.type==='series'&&pixaMacTaste.watched(row));}).sort(function(a,b){
       function interest(row){return (row.piLiked?4:0)+(!row.removed&&!row.temp?4:0)+(row.state&&row.state.timeOffset>0?3:0);}
       return interest(b)-interest(a)||String((b.state||{}).lastWatched||b._mtime||'').localeCompare(String((a.state||{}).lastWatched||a._mtime||''));
     }).slice(0,64)""")
    calendar = calendar.replace("fields.forEach(function(date){", """if(!fields.length&&row.type==='series'&&['Returning Series','In Production','Planned'].indexOf(record.status)>=0)
          results.push({date:'',row:row});
        fields.forEach(function(date){""")
    calendar = calendar.replace("a.date.localeCompare(b.date)", "Number(!!a.recent)-Number(!!b.recent)||(a.date||'9999').localeCompare(b.date||'9999')")
    calendar = calendar.replace("var bucket=item.recent?", "var bucket=!item.date?'Date Unconfirmed':item.recent?")
    calendar = calendar.replace("var last='';", "var shelves=Object.create(null),seen=new Set();")
    calendar = calendar.replace("days===0?'Today':days<7?'This Week':days<14?'Next Week':'Later'", "days<7?'This Week':days<14?'Next Week':days<31?'Coming This Month':days<92?'Coming Soon':'Coming Later'")
    calendar = calendar.replace("if(bucket!==last){node('h4',bucket,holder);last=bucket;}\n          piButton(holder,item.date+' · '+item.row.name,function(){detail(Object.assign({},item.row,{id:item.row._id}));});",
        "var id=pixaMacTaste.identity(item.row,pixaExperience.metadata(item.row));if(seen.has(id))return;seen.add(id);\n"
        "          var rail=shelves[bucket]||(shelves[bucket]=piRail(holder,bucket));piCard(rail,Object.assign({},item.row,{id:item.row._id}));")
    html = html[:start] + calendar + html[end:]
if platform in ("mac","ipad","iphone"):
    import runpy
    html=runpy.run_path("ipad-experience.py")["adapt"](html,platform,settings.get("build",manifest["build"]))
    html = html.replace("Project Fluidity & Reliability ·", "Project Independence Phase 2 ·")
    shell.write_text(html)
    store_path=generated / "PIStore.m"
    store=store_path.read_text()
    lookup = """
static id PIFindLibraryTitle(sqlite3 *db, id identifier) {
    if (![identifier isKindOfClass:NSString.class] || [identifier length] > 160) return nil;
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "SELECT json FROM library WHERE id=?", -1, &stmt, NULL) != SQLITE_OK) return nil;
    sqlite3_bind_text(stmt, 1, [identifier UTF8String], -1, SQLITE_TRANSIENT);
    int step = sqlite3_step(stmt);
    id result = nil;
    if (step == SQLITE_DONE) result = @[];
    if (step == SQLITE_ROW) {
        id row = ReadJSON([NSData dataWithBytes:sqlite3_column_blob(stmt, 0) length:sqlite3_column_bytes(stmt, 0)]);
        if (row) result = @[row];
    }
    sqlite3_finalize(stmt);
    return result;
}
"""
    store=store.replace("void PIDataRequest(", Path("ipad-journal-store.inc").read_text()+lookup+"\nvoid PIDataRequest(",1)
    dispatch = '            else if ([action isEqual:@"libraryGet"])'
    assert store.count(dispatch)==1
    store=store.replace(dispatch,'''            else if ([@[@"journalGet",@"journalStats",@"journalPending",@"journalPut",@"journalRemote",@"journalAck"] containsObject:action ?: @""])
                result=PIJournal(db,action,message[@"value"]);
            else if ([action isEqual:@"libraryGetOne"]) result=PIFindLibraryTitle(db,message[@"value"]);
'''+dispatch,1)
    store_path.write_text(store)
if platform in ("ipad","iphone"):
    marker='            else if ([action isEqual:@"libraryPut"] || [action isEqual:@"libraryRestore"]) {'
    assert store.count(marker)==1
    repair=Path("mac-reconcile-store.inc").read_text()
    repair=repair.replace('                NSURL *journal', '                [NSFileManager.defaultManager createDirectoryAtURL:directory withIntermediateDirectories:YES attributes:nil error:NULL];\n                NSURL *journal',1)
    store_path.write_text(store.replace(marker,repair+marker))
    main_path = generated / "main.m"
    native_main = main_path.read_text()
    assert native_main.count("@implementation App\n") == 1
    native_main = native_main.replace("@implementation App\n", """@implementation App

- (void)applicationDidReceiveMemoryWarning:(UIApplication *)application {
    if ([self isShell:self.web.URL]) {
        [self.web evaluateJavaScript:@"if(window.pixaIPad)pixaIPad.trimArtwork(true)" completionHandler:nil];
    }
}
""")
    start = '            if ([self.playerToken isEqual:token] && [event isEqual:@"closed"]) [self dismissPlayback];\n'
    assert native_main.count(start) == 1
    native_main = native_main.replace(start, "")
    callback = '            [self send:@"liteNativePlayback" arguments:@[token, event, @(time), @(duration), @(sequence)]];'
    assert native_main.count(callback) == 1
    native_main = native_main.replace(callback, """            if ([event isEqual:@"closed"] && [self.playerToken isEqual:token] && [self isShell:self.web.URL]) {
                NSData *payload = [NSJSONSerialization dataWithJSONObject:@[token,event,@(time),@(duration),@(sequence)] options:0 error:NULL];
                NSString *json = [[NSString alloc] initWithData:payload encoding:NSUTF8StringEncoding];
                if (json) {
                    NSString *script = [NSString stringWithFormat:@"window.liteNativePlayback && window.liteNativePlayback.apply(null,%@)",json];
                    [self.web evaluateJavaScript:script completionHandler:^(id result, NSError *error){
                        if ([self.playerToken isEqual:token]) [self dismissPlayback];
                    }];
                    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC), dispatch_get_main_queue(), ^{
                        if ([self.playerToken isEqual:token]) [self dismissPlayback];
                    });
                    return;
                }
                [self dismissPlayback];
            }
            [self send:@"liteNativePlayback" arguments:@[token, event, @(time), @(duration), @(sequence)]];""")
    native_main = native_main.replace("@implementation App\n",
        Path("ipad-artwork-scheme.inc").read_text() + "\n@implementation App\n",1)
    marker = "    WKWebViewConfiguration *config = [WKWebViewConfiguration new];"
    assert native_main.count(marker) == 1
    native_main = native_main.replace(marker, marker + '\n    [config setURLSchemeHandler:[PixaArtworkScheme new] forURLScheme:@"pixa-artwork"];')
    if platform=="ipad":
        launch = "- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {"
        assert native_main.count(launch) == 1
        native_main = native_main.replace(launch, launch + "\n    NSTimeInterval pixaSetupStart = NSProcessInfo.processInfo.systemUptime;")
        loading = "    [self.web loadFileURL:self.shellURL allowingReadAccessToURL:[self.shellURL URLByDeletingLastPathComponent]];"
        assert native_main.count(loading) == 1
        native_main = native_main.replace(loading, """    NSTimeInterval setupMs = (NSProcessInfo.processInfo.systemUptime - pixaSetupStart) * 1000;
        NSString *setupMetric = [NSString stringWithFormat:@"window.pixaNativeSetupMs = %.2f;", setupMs];
        [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:setupMetric
            injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    """ + loading)
    main_path.write_text(native_main)

main = generated / "main.m"
native = main.read_text()
if platform != "mac":
    marker = '        else if ([String(body[@"action"]) isEqual:@"posterThumbnail"])'
    assert native.count(marker) == 1
    native = native.replace(marker, """        else if ([String(body[@"action"]) isEqual:@"artworkStats"] ||
                 [String(body[@"action"]) isEqual:@"artworkClear"]) PIMacArtworkControl(String(body[@"action"]), reply);
""" + marker)
if platform in ("ipad","iphone"):
    stats = 'PIMacArtworkControl(String(body[@"action"]), reply);'
    assert native.count(stats) == 1
    native = native.replace(stats, """PIMacArtworkControl(String(body[@"action"]), ^(id summary, NSString *error) {
            NSMutableDictionary *stats = [summary mutableCopy];
            stats[@"schemeStarts"] = @(PixaSchemeStarts);
            stats[@"coalesced"] = @(PixaSchemeCoalesced);
            stats[@"cancelled"] = @(PixaSchemeCancelled);
            stats[@"failed"] = @(PixaSchemeFailures);
            reply(stats,error);
        });""")
# Remove account bridge entry points after platform adapters finish generating them.
def without_span(source, start, end):
    first = source.index(start)
    return source[:first] + source[source.index(end, first + len(start)):]

native = without_span(native, "- (void)accountRequest:", "- (NSDictionary *)media:")
native = without_span(native, "- (void)dismissTrakt", "- (void)userContentController:")
native = without_span(native, '    if ([message.name isEqual:@"stremioAPI"])', '    NSString *action =')
native = re.sub(r'    } else if \(\[action isEqual:@"connectTrakt"\]\) \{\n[^\n]+\n', '', native, count=1)
native = without_span(native, '    if (webView == self.traktWeb)', '    if ([self isShell:url]')
native = re.sub(r'^@property[^\n]*\btrakt(?:Web|Navigation);\n', '', native, flags=re.M)
native = native.replace('@"stremioAPI", ', '')
native = re.sub(r'^.*(?:\bNSURLSession \*accounts;|self\.accounts =|NSURL \*bridge = \[bundle URLForResource:@"account-bridge"|NSString \*source = \[NSString stringWithContentsOfURL:bridge).*\n',
                '', native, flags=re.M)
native = re.sub(r'^    \[config\.userContentController addUserScript:\[\[WKUserScript alloc\] initWithSource:source\n'
                r'[^\n]+\n', '', native, flags=re.M)
assert 'account-bridge' not in native and 'self.accounts' not in native

assert '@"connectTrakt"' not in native and 'api.strem.io' not in native and 'api.trakt.tv' not in native
# Only the validated episode key crosses into this file lookup.
segment_action = """        if ([String(body[@"action"]) isEqual:@"playbackSegments"]) {
            NSString *video = String(body[@"value"]);
            dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
                id markers = nil;
                if (video.length <= 80 &&
                    [video rangeOfString:@"^tt[0-9]{7,}(:[0-9]+:[0-9]+)?$" options:NSRegularExpressionSearch].location != NSNotFound) {
                    NSString *item = [video componentsSeparatedByString:@":"].firstObject;
                    NSString *suffix = [item substringFromIndex:item.length - 2];
                    NSURL *file = [NSBundle.mainBundle URLForResource:suffix withExtension:@"json" subdirectory:@"Lite/segments"];
                    NSData *data = file ? [NSData dataWithContentsOfURL:file] : nil;
                    id rows = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
                    if ([rows isKindOfClass:NSDictionary.class]) markers = rows[video];
                }
                dispatch_async(dispatch_get_main_queue(), ^{ reply(markers, nil); });
            });
            return;
        }
"""
reply_end = native.index("        };\n", native.index('    if ([message.name isEqual:@"piData"])')) + len("        };\n")
native = native[:reply_end] + segment_action + native[reply_end:]
main.write_text(native.replace('Stremio Lite PI', 'Pixa'))
