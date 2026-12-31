"""Adapt the verified discovery runtime inside the iPad package only."""
import itertools
import re
from pathlib import Path


def legacy_css(css):
    def expand(match):
        selector = match[1]
        groups = re.findall(r":is\(([^()]*)\)", selector)
        template = re.sub(r":is\([^()]*\)", "{}", selector)
        alternatives = itertools.product(*(group.split(",") for group in groups))
        return ",".join(template.format(*items) for items in alternatives) + "{"
    # Individual selectors are expanded separately so comma lists stay valid.
    return re.sub(r"([^{};]+)\{", lambda match:
        expand(match) if ":is(" in match[1] and not match[1].lstrip().startswith("@") else match[0], css)


def adapt(html, platform="ipad", build="11"):
    interface = Path("mac-interface.js").read_text()
    if platform!="mac":
        interface = interface.replace("var nav=el('discoverNav'), selector=node('div','',nav.parentNode)", "var nav=el('discoverNav'), selector=node('div','',el('homePanel').parentNode)")
        interface = interface.replace("nav.hidden=true;", """var brand=el('brandHome'), heading=brand.parentNode;
      heading.parentNode.classList.add('pixaIPadHomeHeader');
      heading.parentNode.appendChild(selector);
      var bar=nav.parentNode;
      heading.parentNode.insertBefore(bar,selector);
      bar.id='pixaIPadNav';
      nav.hidden=true;""")
        start = interface.index("  function smartFilters(")
        end = interface.index("  function catalogueRow(", start)
        interface = interface[:start] + interface[end:]
        interface = interface.replace("    if(collection.smart){smartFilters(collection);return;}\n", "")
        start = interface.index("    var filters=piRail(root,'Smart Filters');")
        end = interface.index("  function curatedShelves(", start)
        interface = interface[:start] + "  }\n" + interface[end:]
    if platform=="iphone":
        start=interface.index("var brand=el('brandHome'), heading=brand.parentNode;")
        end=interface.index("nav.hidden=true;",start)
        interface=interface[:start]+"""var header=el('brandHome').closest('header');
      header.classList.add('pixaIPhoneHomeHeader');
      header.appendChild(selector);
      """+interface[end:]
    interface = interface.replace("var buffer=[], target=30;", "var buffer=[], target=30, activated=false, emptyPages=0;")
    interface = interface.replace("if(busy||done||!rail.isConnected", "if(!activated||busy||done||!rail.isConnected")
    interface = interface.replace("    lazy(rail,load);", "    lazy(rail,function(){activated=true;load();});", 1)
    interface = interface.replace("lazy(rail,function(){baselineScroll=window.scrollY;load();});",
        "lazy(rail,function(){activated=true;baselineScroll=window.scrollY;load();});",1)
    interface = interface.replace("          cards.forEach(function(title){", "          var countBefore=Object.keys(seen).length;\n          cards.forEach(function(title){", 1)
    interface = interface.replace("          else if(rail.scrollWidth-rail.scrollLeft-rail.clientWidth<150)",
        """          else if(Object.keys(seen).length===countBefore&&++emptyPages>=2){
            retry.textContent='Continue browsing';retry.hidden=false;
            status.textContent='No matching titles on the last pages.';
            emptyPages=0;
          }else if(rail.scrollWidth-rail.scrollLeft-rail.clientWidth<150)""")
    interface = interface.replace("logo.src=tmdbImage(entry.logo,'w154');", "pixaIPad.artwork(logo,tmdbImage(entry.logo,'w154'));")
    interface = interface.replace("image.src=tmdbImage(row.backdrop_path,'w780');", "pixaIPad.artwork(image,tmdbImage(row.backdrop_path,'w300'));")
    interface = interface.replace("artwork.src=tmdbImage(path,'w780');", "pixaIPad.artwork(artwork,tmdbImage(path,'w300'));")
    interface = interface.replace("var seeds=pixaMacTaste.seeds(pixaExperience.profile(),kinds(),Date.now(),8)",
                                  "var seeds=pixaIPad.snapshot('seeds:'+dashboardMode,function(){return pixaMacTaste.seeds(pixaExperience.profile(),kinds(),Date.now(),10);})")
    interface = interface.replace("var taste=pixaExperience.profile();", "var taste=pixaIPad.publishedTaste();")
    start = interface.index("    var policy=pixaPolicy(), known=pixaLanguageCache();")
    end = interface.index("    homeSignature=equivalent;", start)
    interface = interface[:start] + """    var equivalent=JSON.stringify([dashboardMode,!!tmdbKey(),pixaIPad.homePolicy(),pixaIPad.period]);
    if(equivalent===homeSignature&&content.children.length){
      pixaIPad.refreshHistory();
      return;
    }
""" + interface[end:]
    interface = interface.replace("watchedShelf(root,'Watch History',dashboardMode==='all'?null:dashboardMode==='movie'?'movie':'series');",
        "pixaIPad.attachHistory(root,function(holder){watchedShelf(holder,'Watch History',dashboardMode==='all'?null:dashboardMode==='movie'?'movie':'series');});")
    interface = interface.replace("var selection=pixaIntelligent.picks(rows.movie,rows.tv,Date.now());",
        "var selection=pixaIPad.snapshot('picks:'+dashboardMode,function(){return pixaIntelligent.picks(rows.movie,rows.tv,Date.now());});")
    interface = interface.replace("          cards.forEach(function(title){", """          if(collection.recommend){
            cards=pixaIPad.snapshot('rank:'+url,function(){return cards;});
          }
          cards.forEach(function(title){""",1)
    interface = interface.replace("    remoteList(rail,collection,{expanded:false});\n  }\n  function tagShelves",
        "    remoteList(rail,collection,{expanded:false,keepEmpty:el('pixaMacDestination').contains(root)});\n  }\n  function tagShelves")
    interface = interface.replace("!options.expanded)rail.parentNode.hidden=true", "!options.expanded&&!options.keepEmpty)rail.parentNode.hidden=true")
    interface = interface.replace("var rail=piRail(root,decades?", "var rail=sharedRail||piRail(root,decades?")
    interface = interface.replace("function browseCards(root,kind,decades,service){", "function browseCards(root,kind,decades,service,sharedRail){")
    interface = interface.replace("browseCards(slot,kind,false,service);", "browseCards(slot,kind,false,service,sharedRail);")
    interface = interface.replace("      var button=piButton(rail,spec[0],function(){expand(collection);});", """      var pool=sharedRail&&(rail.pixaCategories||(rail.pixaCategories=Object.create(null)));
      var existing=pool&&pool[spec[0]];
      if(existing){existing.push(collection);return;}
      var choices=[collection];
      if(pool)pool[spec[0]]=choices;
      var button=piButton(rail,spec[0],function showHub(replace){
        if(choices.length===1){expand(collection);return;}
        open(collection.name,'',function(destination){
          function renderCombined(host, selected, genre, year){
            ['Popular','Recommended for You','Top Rated'].forEach(function(label,index){
              combinedShelf(host,label,choices.map(function(entry){
                var settings=index===2?{sort_by:'vote_average.desc','vote_count.gte':100}:{sort_by:'popularity.desc'};
                var filtered=collection.decade?filterDecade(entry,genre,year):entry;
                return Object.assign(contextualShelf(filtered,label,settings),{recommend:index===1});
              }));
            });
          }
          if(collection.decade)decadeControls(destination,collection,node('div','',destination),renderCombined);
          else renderCombined(destination);
        },null,function(){showHub(true);},replace===true);
      });""")
    interface = interface.replace("kinds().forEach(function(kind){browseCards(root,kind,false);});",
        "var rail=piRail(root,'Browse by Genre');kinds().forEach(function(kind){browseCards(root,kind,false,null,rail);});")
    interface = interface.replace("if(tmdbKey())kinds().forEach(function(kind){browseCards(root,kind,true);});",
        "if(tmdbKey()){var rail=piRail(root,'Browse by Decade');kinds().forEach(function(kind){browseCards(root,kind,true,null,rail);});}")
    interface = interface.replace("var curated=piPersonalCollections().concat(", "var curated=[].concat(")
    interface = interface.replace("    curated.concat(kinds().reduce", "    var recommended=piPersonalCollections();\n"
        "    if(recommended.length)combinedShelf(root,'Recommended for You',recommended);\n"
        "    curated.concat(kinds().reduce",1)
    experience = Path("mac-experience.js").read_text().replace("putPref('piMacTasteMetadata',metadata);",
        "try{localStorage.setItem('piIPadTasteMetadata',JSON.stringify(metadata));}catch(error){}")
    experience = experience.replace("pref('piMacTasteMetadata',{})||{}", "pixaIPad.read('piIPadTasteMetadata',{})")
    experience = experience.replace("active<2", "active<1").replace("ids.length>5000", "ids.length>900").replace("slice(5000)", "slice(900)")
    experience = experience.replace("if(!el('homePanel').hidden&&!window.scrollY&&Date.now()-lastHomeRefresh>30000){lastHomeRefresh=Date.now();buildHome();}", "")
    library = Path("mac-library.js").read_text().replace("  applyMode();piRenderLibraryExtras();",
        "  pixaIPad.librarySearch(piLibraryHeader,dashboard,calendar,function(){return tab;},applyMode);\n  applyMode();piRenderLibraryExtras();")
    html = html.replace("Dynamic Personalisation & Experience · Build 7", f"Project Fluidity & Reliability · {dict(ipad='iPad', iphone='iPhone', mac='Mac')[platform]} Build {build}")
    html = html.replace("meta.id=m.id;", "meta.id=m.id;meta.episodeIdentity=data.external_ids&&data.external_ids.imdb_id;",1)
    html = html.replace("  if(Array.isArray(raw.piHistory)){", """  if(raw.piInferredEpisodes&&typeof raw.piInferredEpisodes==='object'){
    item.piInferredEpisodes={};
    Object.keys(raw.piInferredEpisodes).filter(piIdentifier).slice(0,1500).forEach(function(id){
      if(raw.piInferredEpisodes[id]&&(!item.piEpisodes||item.piEpisodes[id]!==false))item.piInferredEpisodes[id]=true;
    });
  }
  if(Array.isArray(raw.piHistory)){""",1)
    html = html.replace("'piHistory','piEpisodes','piLikedAt'", "'piHistory','piEpisodes','piInferredEpisodes','piLikedAt'",1)
    html = html.replace("if(on)map[id]=true;else delete map[id]", """if(on)map[id]=true;else delete map[id];
      item.piEpisodes=Object.assign({},item.piEpisodes);item.piEpisodes[id]=on;
      if(item.piInferredEpisodes)delete item.piInferredEpisodes[id]""",1)
    # Use the same explicit episode records in season counts, card labels and the player list.
    legacy_watch = "return decodeWatch(item&&item.state&&item.state.watched,ids)"
    assert html.count(legacy_watch) == 1
    html = html.replace(legacy_watch,
        "var legacy={};try{legacy=decodeWatch(item&&item.state&&item.state.watched,ids)}catch(error){}return pixaProgress.watchedMap(item,ids,legacy)")
    start = html.index("  if(rec.mediaType==='series'&&(!rec.watchIds||rec.watchIds.indexOf(rec.video)<0)){")
    end = html.index("  syncBusy=true;",start)
    # Persist completion offline with the current episode ID. Unknown metadata cannot establish a next episode.
    html = html[:start] + html[end:]
    html = html.replace("try{watched=decodeWatch(state.watched,rec.watchIds)}catch(error){release(true);return}",
        """var ids=rec.watchIds||[], released=rec.releasedIds||[];
      try{watched=pixaProgress.watchedMap(item,ids,decodeWatch(state.watched,ids))}catch(error){watched=pixaProgress.watchedMap(item,ids,{})}
      if(item.piEpisodes&&item.piEpisodes[rec.video]===false&&newer){release(true);return}""",1)
    html = html.replace("index=rec.releasedIds.indexOf(rec.video)", "index=released.indexOf(rec.video)",1)
    html = html.replace("active=rec.releasedIds.indexOf(state.video_id)", "active=released.indexOf(state.video_id)",1)
    html = html.replace("if(preserve&&already){release(true);return}", "if(preserve&&already&&item.piEpisodes&&item.piEpisodes[rec.video]===true){release(true);return}",1)
    html = html.replace("state.watched=encodeWatch(watched,rec.watchIds);", "if(ids.indexOf(rec.video)>=0)state.watched=encodeWatch(watched,ids);",1)
    html = html.replace("var next=index<0?null:rec.releasedIds.slice(index+1).filter(function(id){return !watched[id]})[0];",
        "var next=pixaProgress.nextEpisode(released,rec.video,watched);",1)
    html = html.replace("if(knownCredits&&time>=outro&&!rec.completionQueued", "if(liteAtCredits(rec,time,duration)&&!rec.completionQueued",1)
    html = html.replace("if(el('autoSync').checked)finishCloud(rec);\n      litePostPlay(rec);",
        "if(el('autoSync').checked&&liteAtCredits(rec,time,duration))finishCloud(rec);\n      litePostPlay(rec);",1)
    # Local SQLite is authoritative. Render before add-on and remote catalogue hydration.
    boot = "el('continueList').textContent='Loading your watch progress…';show('homePanel');loadAccount(++session)"
    assert html.count(boot) == 1
    html = html.replace(boot, """liteBootDone();el('continueList').textContent='Restoring local progress…';show('homePanel');
      var startup=++session, started=performance.now();
      var restored=typeof window.pixaRestoreHomeEarly==='function'&&window.pixaRestoreHomeEarly();
      piData('libraryGet',null,function(error,rows){
        if(startup!==session||auth!==saved)return;
        if(!error&&Array.isArray(rows))libraryItems=rows;
        liteBootDone();renderContinue();
        if(!restored)buildHome();
        else pixaIPad.refreshHistory();
        piRenderLibraryExtras();
        pixaIPad.localReady(performance.now()-started);
        setTimeout(function(){if(startup===session)loadAccount(startup,false,true);},0);
      })""",1)
    interface = interface.replace("    lazy(rail,load);\n  }\n  function activityRows",
        """    var saved=pixaIPad.cached('picks:'+dashboardMode);
    if(saved&&saved.length){
      saved.forEach(function(title){piCard(rail,title);});
      status.hidden=true;
    }
    if(!saved||!pixaIPad.fresh('picks:'+dashboardMode))lazy(rail,load);
  }
  function activityRows""",1)
    interface = interface.replace("            selection.forEach(function(title){piCard(rail,title);});",
        """            if(saved&&saved.length){
              if(!selection.length||JSON.stringify(saved)===JSON.stringify(selection))return;
              Array.prototype.forEach.call(rail.querySelectorAll('.piMediaCard'),function(card){card.remove();});
            }
            selection.forEach(function(title){piCard(rail,title);});""",1)
    # A native wallpaper or poster URL stays stable in WebKit and does not cross the JavaScript bridge as Base64.
    thumbnail = "function piThumbnail(url,done){"
    assert html.count(thumbnail) == 1
    html = html.replace(thumbnail, thumbnail + r"""
  if(location.protocol==='file:'&&window.liteNativeUIKit&&/^https:\/\/image\.tmdb\.org\/t\/p\//.test(url)){
    done(url.replace(/^https:/,'pixa-artwork:'));return;
  }""",1)
    html = html.replace("if(typeof image.decode==='function')image.decode()", "if(location.protocol!=='file:'&&typeof image.decode==='function')image.decode()",1)
    html = html.replace("if(event === 'ended' && rec.titleMeta) litePostPlay(rec);",
        "if(event === 'ended' && rec.titleMeta && !rec.pixaPostPlay) litePostPlay(rec);",1)
    html = html.replace("if (event === 'ended' && rec.titleMeta) litePostPlay(rec);",
        "if (event === 'ended' && rec.titleMeta && !rec.pixaPostPlay) litePostPlay(rec);",1)
    html = html.replace("else if(event==='ended')el('liteClose').click();",
        "else if(event==='ended'&&!rec.pixaPostPlay)el('liteClose').click();",1)
    custom_credits = "!el('player').hidden&&el('autoSync').checked)finishCloud(rec);"
    html = html.replace(custom_credits, custom_credits + """
  if(!rec.pixaPostPlay&&rec.titleMeta&&!v.paused&&!v.seeking&&
    liteAtCredits(rec,time,duration)&&!el('player').hidden&&el('litePlayerPanel').hidden&&!nextVideos[rec.video]){
    rec.pixaPostPlay=true;rec.creditsShown=true;
    litePostPlay(rec);
  }""",1)
    html = html.replace("  tmdbFind({id:rec.item,type:rec.mediaType},function(error,title){",
        """  var cachedPicks=pixaIPad.cached('picks:all')||[];
  var eligible=cachedPicks.filter(function(title){
    return title.id!==rec.item&&(!rec.titleMeta||title.name!==rec.titleMeta.name)&&
      !libraryItems.some(function(item){
        return item.piTMDB&&title.id==='tmdb:'+piKind(item)+':'+item.piTMDB&&piIsWatched(item);
      });
  }).slice(0,3);
  if(eligible.length){
    status.hidden=true;
    eligible.forEach(function(title){
      addCard(related,{id:title.id,name:title.name,poster:title.poster,type:title.type,
        label:title.type==='series'?'TV show':'Movie',action:'View title'},function(){detail(title);});
    });
    return;
  }
  tmdbFind({id:rec.item,type:rec.mediaType},function(error,title){""",1)
    html = html.replace("if(state.timesWatched>0||state.flaggedWatched>0)return true;",
        """if(state.timesWatched>0||state.flaggedWatched>0||item.piWatched===true)return true;
  if(item.type==='series'&&pixaProgress.historyEpisodes(item).length)return true;""",1)
    html = html.replace("      var known=settingsHistorySeries[item._id];",
        """      var known=settingsHistorySeries[item._id];
      var local=pixaProgress.historyEpisodes(item);
      if(!known&&local.length){
        known={ids:local.map(function(episode){return episode.id;}),videos:Object.create(null),localOnly:true};
        local.forEach(function(episode){known.videos[episode.id]=episode;});
        renderEpisodes(known);
        known=null;
      }""",1)
    html = html.replace("if(error||!result||!result.meta){episodes.textContent='Episode details unavailable. Tap Episodes to try again.';return}",
        "if(error||!result||!result.meta){if(!local.length)episodes.textContent='Episode details unavailable. Tap Episodes to try again.';return}",1)
    html = html.replace("try{watched=decodeWatch(item.state.watched,known.ids)}",
        """try{watched=pixaProgress.watchedMap(item,known.ids,known.localOnly?{}:decodeWatch(item.state.watched,known.ids))}""",1)
    html = html.replace("      addClear(actions,'Clear series'", "      var oldClear=actions.querySelector('.settingsHistoryClear');if(oldClear)oldClear.remove();\n      addClear(actions,'Clear series'",1)
    html = html.replace("node('span',title,episodeRow);",
        """node('span',title,episodeRow);
        if(episode.at)node('small',new Date(episode.at).toLocaleDateString(),episodeRow);""",1)
    history_clear = html.index("    button.setAttribute('aria-label','Clear watch history for '+name);")
    begin = html.index("    button.onclick=function(){", history_clear)
    end = html.index("    };", begin)+len("    };")
    html = html[:begin] + """    button.onclick=function(){
      if(!confirm('Clear watch history and resume progress for '+name+', and mark it unwatched on synced devices?'))return;
      button.disabled=true;
      piClearViewingHistory({id:item._id,type:item.type,name:name},targets,function(error){
        button.disabled=false;
        settingsHistoryStatus.textContent=error?error.message:'Viewing history cleared.';
        if(!error){renderHomeWatchHistory();drawSettingsHistory();if(typeof pixaJournalRows!=='undefined')pixaJournal.show(pixaJournalRows);}
      });
    };""" + html[end:]
    interface = interface.replace("    homeSignature=equivalent;", "    homeSignature=equivalent;pixaIPad.rebuiltHome();",1)
    interface = interface.replace("      var at=historyDate(record), key=",
        "      if(!visibleWatchHistory(record)&&historyLedger()[record._id])return;\n      var at=historyDate(record), key=",1)
    # Completion evidence follows the actual episode, even if Continue Watching advances to the next one.
    html = html.replace("if(watched)return 100;", """var history=libraryItems.find(function(row){return row._id===item;});
  var explicit=history&&(history.piEpisodes||{})[video];
  if(explicit!==false&&(watched||pixaProgress.evidence(history,video).watched))return 100;""",1)
    html = html.replace("m.state&&m.state.timeOffset>0}).sort", "m.state&&pixaProgress.unfinished(m)}).sort",2)
    html = html.replace("      watched[rec.video]=true;", """      watched[rec.video]=true;
      item.piEpisodes=Object.assign({},item.piEpisodes);
      item.piEpisodes[rec.video]=true;""",1)
    html = html.replace("    item._mtime=new Date().toISOString();\n    api('datastorePut',{authKey:key,collection:'libraryItem',changes:[item]},function(error){",
        "    item.pixaCompletedVideo=rec.video;\n    item.piHistory=(item.piHistory||[]).concat([{video:rec.video,at:job.at}]);\n"
        "    item._mtime=new Date().toISOString();\n    api('datastorePut',{authKey:key,collection:'libraryItem',changes:[item]},function(error){",1)
    html = html.replace("if(state.timesWatched>Number(old&&old.state&&old.state.timesWatched||0)&&piDate(state.lastWatched)){",
        "if(!item.pixaCompletedVideo&&state.timesWatched>Number(old&&old.state&&old.state.timesWatched||0)&&piDate(state.lastWatched)){")
    html = html.replace("      piPut(changes,done);", """      changes.forEach(function(item){
        var rec=typeof playingRecord!=='undefined'&&playingRecord;
        if(!item.pixaCompletedVideo&&rec&&!rec.completionQueued&&rec.item===item._id&&item.state&&item.state.video_id===rec.video){
          var old=prior[item._id], state=old&&old.state;
          if(!state||state.timeOffset!==item.state.timeOffset||state.video_id!==item.state.video_id){
            if(!rec.pixaPlaybackStarted)rec.pixaPlaybackStarted=rec.started||Date.now();
            rec.pixaPlaybackSequence=(rec.pixaPlaybackSequence||0)+1;
            item.piPlayback={started:rec.pixaPlaybackStarted,session:String(rec.pixaPlaybackStarted)+':'+rec.video,
              sequence:rec.pixaPlaybackSequence,video:rec.video,replay:(rec.pixaContinuous||0)>=8};
          }
        }
      });
      piPut(changes,done);""",1)
    html = html.replace("  item.piProgressAt=piDate(raw.piProgressAt)||item._mtime;", """  item.piProgressAt=piDate(raw.piProgressAt)||item._mtime;
  var event=raw.piPlayback;
  if(event&&piIdentifier(event.video)&&Number.isSafeInteger(event.started)&&Number.isSafeInteger(event.sequence)&&event.sequence>0){
    item.piPlayback={video:event.video,started:event.started,sequence:event.sequence,
      session:piText(event.session,120),replay:event.replay===true};
  }""")
    start = html.index("function piCloudMerge(")
    stop = html.index("function piSync(",start)
    html = html[:start]+html[start:stop].replace("return piClean(result);","return piClean(pixaProgress.reconcile(local,remote,result));")+html[stop:]
    html = html.replace("  if(known)return time>=known;\n  return duration-time<=Math.min(duration*.05,rec.mediaType==='movie'?300:90);",
        "  return pixaProgress.credits(rec,time,duration,known);")
    html = html.replace("  if (event === 'progress' || seekResult) {", """  if (event === 'progress' || seekResult) {
    if(seekResult){rec.pixaSample=null;rec.pixaContinuous=0;}
    else if(!rec.awaitResume&&!state.paused){
      pixaProgress.observe(rec,time,Date.now());
      if(liteAtCredits(rec,time,duration)){
        if(el('autoSync').checked)finishCloud(rec);
        if(!rec.pixaPostPlay&&!rec.offline&&rec.titleMeta&&!nextVideos[rec.video]){
          rec.pixaPostPlay=true;
          litePostPlay(rec);
        }
      }
    }""",1)
    html = html.replace("v.addEventListener('seeked',saveLocal);", """v.addEventListener('timeupdate',function(){
  if(playingRecord&&!playingRecord.native&&!v.paused&&!v.seeking)pixaProgress.observe(playingRecord,v.currentTime,Date.now());
});
v.addEventListener('seeking',function(){if(playingRecord){playingRecord.pixaSample=null;playingRecord.pixaContinuous=0;}});
v.addEventListener('seeked',saveLocal);""",1)
    html = html.replace("function piSync(config,session){", "function piSync(config,session,fullHistory){",1)
    html = html.replace("var cursor=Number(saved.cursor)||0, known=", "var cursor=fullHistory===true?0:Number(saved.cursor)||0, known=",1)
    html = html.replace("function piRunSync(){", "function piRunSync(fullHistory){",1)
    html = html.replace("return piSync(config,session);", "return piSync(config,session,fullHistory===true);",1)
    html = html.replace("var saved=piProfile;", """
var fluidDiagnostics=piSettingsCard('Build 11 Diagnostics');
piButton(fluidDiagnostics,'Reconcile Available Cloud History',function(){piRunSync(true);});
var fluidExport=node('textarea','',fluidDiagnostics);
fluidExport.readOnly=true;fluidExport.hidden=true;
fluidExport.setAttribute('aria-label','Copy diagnostic report');
piButton(fluidDiagnostics,'Prepare Diagnostics Export',function(){
  Promise.all([
    piNativeAsync('artworkStats',null).catch(function(){return null;}),
    piNativeAsync('pendingGet',null).catch(function(){return null;}),
    piNativeAsync('syncGet',null).catch(function(){return null;}),
    piNativeAsync('journalStats',null).catch(function(){return null;})
  ]).then(function(values){
    fluidExport.value=JSON.stringify(Object.assign(pixaIPad.diagnostics(values[0],values[1],values[2]),{viewingJournal:values[3]}),null,2);
    fluidExport.hidden=false;fluidExport.focus();fluidExport.select();
  });
});
var saved=piProfile;""",1)
    html = html.replace("section===recommendedMovies||section===recommendedTV;", "section===recommendedMovies||section===recommendedTV||section===episodes;")
    html = html.replace("function deferArtwork(im,url){", "function deferArtwork(im,url){if(piPoster(url)){pixaIPad.lazyArtwork(im,url);return;}")

    html = html.replace("label.hidden=true;piRememberPoster(id,url);complete();",
        "label.hidden=true;piRememberPoster(id,url);complete();pixaIPad.track(image);")
    html = html.replace("image.src=src;\n      });", "image.src=src;image.pixaArtURL=url;\n      });", 1)
    html = html.replace("show(stored.url);", "pixaIPad.artwork(im,stored.url);finished=true;")
    html = html.replace("var probe=new Image();probe.onload=function(){try{localStorage.setItem(key,JSON.stringify({day:artDay,url:u}))}catch(e){}if(!finished)show(u)};probe.src=u",
        "try{localStorage.setItem(key,JSON.stringify({day:artDay,url:u}))}catch(e){}if(!finished){finished=true;clearTimeout(timer);pixaIPad.artwork(im,u);}")
    html = html.replace("if(paths.length>60)", "if(paths.length>120)")
    html = html.replace("try{localStorage.setItem('piCollectionPagesV1',JSON.stringify(piCollectionCache));}catch(failure){}",
        "pixaIPad.persistCatalogue(piCollectionCache);")
    html = html.replace("function loadAccount(id,stay){account(",
        "function loadAccount(id,stay){var accountStart=performance.now();account(",1)
    html = html.replace("update:false},function(err,a){if(id!==session)return;",
        "update:false},function(err,a){if(id!==session)return;pixaIPad.accountReady(performance.now()-accountStart);",1)
    actor = "function actorProfile(person,parent){"
    assert html.count(actor) == 1
    html = html.replace(actor, "function legacyActorProfile(person,parent){",1)
    html = html.replace("actorProfile({name:p.name,tmdbId:p.id,image:{medium:url}},parent)",
                        "actorProfile({name:p.name,tmdbId:p.id,image:{medium:url}},parent,m)")
    html = html.replace("back.setAttribute('aria-label','Close title details');",
                        "pixaCast.titleBack(back);back.setAttribute('aria-label','Close title details');",1)
    if platform=="ipad":
        interface = interface.replace("  buildHome=function(){", """  window.pixaRestoreHomeEarly=function(){
    if(pref('pixaFreshHomeOnLaunch',false)||!pixaHomePresentation.hasSnapshot(dashboardMode,pixaIPad.homePolicy()))return false;
    buildHome();
    return !!el('homeCatalogs').querySelector('.piMediaCard');
  };
  var startupSettings=piSettingsCard('Home Startup');
  pixaCheck(startupSettings,'Show saved Home on launch',!pref('pixaFreshHomeOnLaunch',false),function(on){
    putPref('pixaFreshHomeOnLaunch',!on);
  });
  buildHome=function(){""",1)
    interface = interface.replace("    var fragment=node('div','',content);",
        """    var buildStart=performance.now(),fragment=node('div','',content);
    pixaHomePresentation.begin(fragment,dashboardMode,pixaIPad.homePolicy());""",1)
    interface = interface.replace("    });\n  };\n  function shortcuts(root){",
        "    });\n    pixaHomePresentation.built(performance.now()-buildStart);\n  };\n  function shortcuts(root){",1)
    interface = interface.replace("    status.classList.add('pixaRailStatus');",
        """    status.classList.add('pixaRailStatus');
    var hasSnapshot=!!rail.querySelector('.piMediaCard');
    if(hasSnapshot)status.hidden=true;""",1)
    interface = interface.replace("busy=false;status.hidden=false;status.textContent='Could not load this collection.';",
        "busy=false;status.hidden=hasSnapshot;status.textContent='Could not load this collection.';",1)
    interface = interface.replace("busy=false;status.hidden=Object.keys(seen).length>0;",
        "busy=false;status.hidden=hasSnapshot||Object.keys(seen).length>0;",1)
    interface = interface.replace("if(!--remaining&&!total)rail.parentNode.hidden=true;",
        "if(!--remaining&&!total&&!rail.querySelector('.piMediaCard'))rail.parentNode.hidden=true;",1)
    interface = interface.replace("feeds.className='pixaHomeFeeds';", "feeds.className='pixaHomeFeeds';feeds.style.minHeight='1px';",1)
    interface = interface.replace("    pixaExperience.enrich();", "",1)
    interface = interface.replace("    pixaHomePresentation.built(performance.now()-buildStart);",
        "    pixaHomePresentation.built(performance.now()-buildStart);\n    setTimeout(function(){if(fragment.isConnected&&!liteNativeIsolating())pixaExperience.enrich();},0);",1)
    html = html.replace("function loadAccount(id,stay){", "function loadAccount(id,stay,background){",1)
    html = html.replace("pixaIPad.accountReady(performance.now()-accountStart);if(err){",
        """pixaIPad.accountReady(performance.now()-accountStart);
    if(background&&err){account('Local profile available · add-ons unavailable');return;}
    if(err){""",1)
    html = html.replace("refreshCatalogs();discoverLoaded=false;show(stay?'settings':'homePanel');buildHome();el('library').click()",
        """refreshCatalogs();discoverLoaded=false;
    if(!background){show(stay?'settings':'homePanel');buildHome();el('library').click();}""",1)
    html = html.replace('id="continueList">Sign in to load your watch progress.', 'id="continueList">')
    html = html.replace("settingsHistoryRows=node('div','',settingsHistoryCard);",
        """var pixaJournalRows=node('div','',settingsHistoryCard);
    settingsHistoryRows=node('div','',settingsHistoryCard);
    var earlier=node('h3','Earlier viewing history',settingsHistoryCard);
    settingsHistoryCard.insertBefore(earlier,settingsHistoryRows);""",1)
    html = html.replace("  drawSettingsHistory();\n  refreshHomeProgress();",
        "  pixaJournal.show(pixaJournalRows);drawSettingsHistory();",1)
    html = html.replace("function finishCloud(rec,done){",
        "function finishCloud(rec,done){pixaJournal.checkpoint(rec,playbackTime(),playbackDuration(),true);",1)
    html = html.replace("pixaProgress.observe(rec,time,Date.now());",
        """pixaProgress.observe(rec,time,Date.now());
      if(time>0)pixaJournal.checkpoint(rec,time,duration,false);""",1)
    html = html.replace("  saveLocal();\n  state.phase = 'closed';",
        """  saveLocal();
  if(event==='ended'||event==='closed'&&!rec.pixaCheckInExpired&&liteAtCredits(rec,time,duration))
    pixaJournal.checkpoint(rec,time,duration,true);
  if(event==='closed'&&!rec.skipToNext)pixaJournal.end();
  state.phase = 'closed';""",1)
    html = html.replace("v.addEventListener('ended',function(){saveLocal();var rec=playingRecord;",
        "v.addEventListener('ended',function(){saveLocal();var rec=playingRecord;if(rec&&v.getAttribute('src')===rec.url)pixaJournal.checkpoint(rec,v.currentTime,v.duration,true);",1)
    html = html.replace("if(playingRecord&&!playingRecord.native&&!v.paused&&!v.seeking)pixaProgress.observe(playingRecord,v.currentTime,Date.now());",
        """if(playingRecord&&!playingRecord.native&&!v.paused&&!v.seeking&&!playingRecord.awaitResume&&v.readyState>=2){
    pixaProgress.observe(playingRecord,v.currentTime,Date.now());
    if(v.currentTime>0&&v.getAttribute('src')===playingRecord.url)
      pixaJournal.checkpoint(playingRecord,v.currentTime,v.duration,false);
  }""",1)
    html = html.replace("el('liteClose').onclick=function(){liteCancelled=true;saveLocal();",
        "el('liteClose').onclick=function(){liteCancelled=true;saveLocal();pixaJournal.end();",1)
    html = html.replace("return piSync(config,session,fullHistory===true);",
        """return piSync(config,session,fullHistory===true).then(function(status){
          return pixaJournal.sync(config,session).then(function(){return status;});
        });""",1)
    title_start=html.index("var piOriginalDetail=detail;")
    title_end=html.index("request=function(url,done){",title_start)
    html=html[:title_start]+"""var piOriginalDetail=detail, pixaTitleIntent=0, pixaStaleTitles=0;
detail=function(media,prepare){
  var ticket=++pixaTitleIntent, m=Object.assign({},media);
  function display(){
    if(ticket!==pixaTitleIntent){pixaStaleTitles++;return;}
    if(prepare&&prepare()===false)return;
    piOriginalDetail(m);
  }
  if(!piTMDBID(m)){display();return;}
  tmdb(piKind(m)+'/'+piTMDBID(m)+'/external_ids',function(error,record){
    if(!error&&record&&/^tt[0-9]+$/.test(record.imdb_id||''))m.id=record.imdb_id;
    display();
  });
};
"""+html[title_end:]
    html=html.replace("function show(id){", "function show(id){if(typeof pixaTitleIntent==='number')pixaTitleIntent++;",1)
    html=html.replace("seasonText.textContent=seasonName(selected);",
        "if(seasonText.textContent!==seasonName(selected))seasonText.textContent=seasonName(selected);",1)
    html=html.replace("seasonPicker.value=selected||'';", "if(seasonPicker.value!==(selected||''))seasonPicker.value=selected||'';",1)
    html=html.replace("function syncSeason(){", "function syncSeason(){var previousSeason=selected;",1)
    html=html.replace("  seasonHeading();\n  updateEpisodeControls();\n}\nepisodes.addEventListener('scroll'",
        "  if(previousSeason!==selected){seasonHeading();updateEpisodeControls();}\n}\nepisodes.addEventListener('scroll'",1)
    html=html.replace("function refreshWatched(){try{history=watchState(m.id,ids);historyError=''}catch(ex){historyError=ex.message}renderEpisodes()}",
        """function refreshWatched(){
  try{history=watchState(m.id,ids);historyError='';}catch(ex){historyError=ex.message;}
  Array.prototype.forEach.call(episodes.querySelectorAll('.episodeCard'),function(card){
    var id=card.getAttribute('data-video'), entry=m.liteEpisodes[id], watched=!!history[id];
    if(!entry)return;
    var circle=card.querySelector('.episodeSelectCircle'), mark=card.querySelector('.episodeMark');
    if(circle){circle.classList.toggle('alreadyWatched',watched);var tick=picked[id]||watched?'✓':'';if(circle.textContent!==tick)circle.textContent=tick;}
    if(mark){var label=historyError?'History unavailable':watched?'✓ Watched':'○ Mark watched';if(mark.textContent!==label)mark.textContent=label;}
    var line=card.querySelector('.episodeText small');
    if(line){var text='S'+entry.season+' · E'+entry.episode+(watched?' · Watched ✓':id===m.resumeVideo?' · Continue watching':'');if(line.textContent!==text)line.textContent=text;}
    drawEpisodeProgress(card.querySelector('.episodePic'),entry);
  });
  seasonHeading();updateEpisodeControls();
}""",1)
    html=html.replace("  seasonHeading();\n  liteEpisodeContext.reveal();", "  refreshWatched();\n  liteEpisodeContext.reveal();",1)
    html=html.replace("else if(state&&state.video_id&&state.video_id!==rec.video)liteEpisodeContext.refresh(state.video_id,Number(state.timeOffset)/1000);",
        """else if(state&&state.video_id&&state.video_id!==rec.video)liteEpisodeContext.refresh(state.video_id,Number(state.timeOffset)/1000);
      else liteEpisodeContext.refresh(rec.video,0);""",1)
    html = html.replace("var ids=rec.watchIds||[], released=rec.releasedIds||[];",
        "var ids=rec.watchIds||[], released=rec.releasedIds||[], bitmapReadable=true;",1)
    html = html.replace("catch(error){watched=pixaProgress.watchedMap(item,ids,{})}",
        "catch(error){bitmapReadable=false;watched=pixaProgress.watchedMap(item,ids,{})}",1)
    html = html.replace("if(ids.indexOf(rec.video)>=0)state.watched=encodeWatch(watched,ids);",
        "if(bitmapReadable&&ids.indexOf(rec.video)>=0)state.watched=encodeWatch(watched,ids);",1)
    html = html.replace("var next=pixaProgress.nextEpisode(released,rec.video,watched);",
        """var next=pixaProgress.nextEpisode(released,rec.video,watched);
        if(!next&&released.indexOf(rec.video)<0&&rec.pixaNext&&
          !pixaProgress.evidence(item,rec.pixaNext).watched)next=rec.pixaNext;
        if(next&&item.removed)item.temp=true;""",1)
    html = html.replace("mediaType:rec.mediaType,started:rec.started,\n        titleMeta:",
        """mediaType:rec.mediaType,started:rec.started,pixaNext:rec.pixaNext,
        watchIds:rec.watchIds,releasedIds:rec.releasedIds,
        titleMeta:""",1)
    html = html.replace("    rec.completionQueued=true;",
        """    var successor=nextVideos[rec.video];
    if(successor&&successor.id===rec.item&&piIdentifier(successor.resumeVideo))rec.pixaNext=successor.resumeVideo;
    rec.completionQueued=true;""",1)
    html = html.replace("catch(error){node('p','Watched episodes could not be read.',episodes);return}",
        """catch(error){
        watched=pixaProgress.watchedMap(item,known.ids,{});
        if(!known.ids.some(function(id){return watched[id];}))
          node('p','Some older watched episodes could not be matched to this episode list.',episodes);
      }""",1)
    html = html.replace("var targets=known.ids.filter(function(id){return watched[id]&&hidden.indexOf(id)<0});",
        """var targets=known.ids.filter(function(id){return watched[id]&&hidden.indexOf(id)<0});
      pixaProgress.historyEpisodes(item).forEach(function(episode){
        if(hidden.indexOf(episode.id)<0&&targets.indexOf(episode.id)<0){
          targets.push(episode.id);known.videos[episode.id]=episode;
        }
      });""",1)
    html = html.replace("if(el('autoSync').checked&&liteAtCredits(rec,playbackTime(),playbackDuration())){finishCloud(rec);",
        "if(liteAtCredits(rec,playbackTime(),playbackDuration())){finishCloud(rec);",1)
    html = html.replace("if(el('autoSync').checked)syncProgress(true)}\n}\nwindow.addEventListener('online'",
        "syncProgress(true)}\n}\nwindow.addEventListener('online'",1)
    html = html.replace("rec.item && el('autoSync').checked) {\n    finishCloud(rec, done);",
        "rec.item) {\n    finishCloud(rec, done);",1)
    html = html.replace("    if (el('autoSync').checked) syncProgress(true);\n    done();",
        "    if (event==='closed'||el('autoSync').checked) syncProgress(true);\n    done();",1)
    # Keep immediate cache reads; avoid serialising the poster index on every load.
    html = html.replace("var piArtCache=Object.create(null);",
        """var piArtCache=Object.create(null), pixaPosterFlush=0;
function pixaFlushPosterIndex(){
  clearTimeout(pixaPosterFlush);pixaPosterFlush=0;
  try{localStorage.setItem('piPosterCacheV1',JSON.stringify(piArtCache));}catch(error){}
}
window.addEventListener('pagehide',function(){if(pixaPosterFlush)pixaFlushPosterIndex();});
document.addEventListener('visibilitychange',function(){if(document.hidden&&pixaPosterFlush)pixaFlushPosterIndex();});""",1)
    needle = "try{localStorage.setItem('piPosterCacheV1',JSON.stringify(piArtCache));}catch(error){}"
    first = html.index(needle)
    second = html.index(needle,first+len(needle))
    html = html[:second]+"if(!pixaPosterFlush)pixaPosterFlush=setTimeout(pixaFlushPosterIndex,350);"+html[second+len(needle):]
    html = html.replace("image.piEnqueuePoster=function(){", "image.piEnqueuePoster=function(prefetch){",1)
    html = html.replace("if(bounds.bottom>0&&bounds.top<window.innerHeight)piArtJobs.unshift(job);",
        "if(!prefetch&&bounds.bottom>0&&bounds.top<window.innerHeight)piArtJobs.unshift(job);",1)
    html = html.replace("if(entry.target.piEnqueuePoster)entry.target.piEnqueuePoster();",
        "if(entry.target.piEnqueuePoster){entry.target.piEnqueuePoster();pixaIPad.warmShelf(entry.target);}",1)
    html = html.replace("    if(bounds.width>0&&bounds.height>0&&bounds.bottom>0&&bounds.top<window.innerHeight)image.piEnqueuePoster();\n    else {",
        """    {
      // Observe the real clipped viewport even when a tile has a vertical bounding box.
""",1)
    html = html.replace("function closeNativePlayback() {", "function closeNativePlayback() {\n  if(playingRecord&&playingRecord.native&&playingRecord.native.phase!=='closed')pixaIPad.phase('playerClose');",1)
    html = html.replace("  if(event==='closed'&&!rec.offline&&!el('player').hidden){",
        "  if(event==='closed')pixaIPad.phase('playerClose');\n  if(event==='closed'&&!rec.offline&&!el('player').hidden){",1)
    files = ("pixa-tags.js","ipad-progress.js","ipad-journal.js","ipad-experience.js","ipad-home-presentation.js","ipad-cast-page.js","ipad-search-transport.js","intelligent-discovery.js","mac-taste.js")
    js = "\n".join(Path(name).read_text() for name in files if platform!="mac" or name!="ipad-search-transport.js")
    js += "\nfunction actorProfile(person,parent,media){pixaCast.open(person,parent,media);}"
    js += "\n"+experience+"\n"+interface+"\n"+library+"\n"+Path("episode-reconcile-core.js").read_text()+"\n"+Path("mac-reconcile.js").read_text()
    html = html.replace("var saved=piProfile;",js+"\nvar saved=piProfile;",1)
    css = legacy_css(Path("mac-interface.css").read_text())+Path("ipad-experience.css").read_text()
    if platform=="mac":
        css=Path("mac-interface.css").read_text()+"\n.pixaCastCovered"+Path("ipad-experience.css").read_text().split(".pixaCastCovered",1)[1]
        html=html.replace("location.protocol==='file:'&&window.liteNativeUIKit","false&&window.liteNativeUIKit")
    css+=Path("pixa-tags.css").read_text()
    if platform=="ipad":
        css+="""
body.liteTopNavigation:not(.signInView):not(.cleanPlayer)>header.pixaIPadHomeHeader {
  box-sizing:border-box; width:100vw;
  margin-left:calc(50% - 50vw)!important; margin-right:calc(50% - 50vw)!important;
  padding-left:22px!important; padding-right:22px!important;
  padding-left:calc(22px + env(safe-area-inset-left))!important;
  padding-right:calc(22px + env(safe-area-inset-right))!important;
}
"""
    if platform=="iphone":
        css+=Path("iphone-layout.css").read_text()
    return html.replace("</head>","<style>"+css+"</style></head>")


def update_baseline_test(path):
    """Keep the pre-port fixture's data, playback and subtitle regressions."""
    text = path.read_text()
    start = text.index("      await page.evaluate(()=>{\n        piTest.showPage('discover');")
    end = text.index("      await page.evaluate(()=>{piTest.showPage('libPanel')",start)
    text = text[:start] + text[end:]
    start = text.index("    const baseline=process.env.PI_SEARCH_BASELINE")
    end = text.index("    assert.deepEqual(legacy,[]);",start)
    text = text[:start] + """    await page.locator('#homeSearchToggle').evaluate(button=>button.click());
    await page.locator('#homeSearch').fill('fixture');
    await page.waitForFunction(()=>document.querySelectorAll('#homeSearchResults .pixaSearchRail .piArtFrame').length===24);
    assert.equal(await page.locator('#homeSearchResults .piSearchPerson').count(),8);
""" + text[end:]
    path.write_text(text)
