var pixaIPad=window.pixaIPad=(function(){
  var period=Math.floor(Date.now()/86400000), key='pixaIPadDiscoverySnapshotV1', previous=read(key,{});
  var state=previous.period===period?previous:{period:period,entries:{},fallback:{}};
  if(previous.period!==period){
    Object.keys(previous.entries||{}).forEach(function(name){
      if(name.indexOf('picks:')===0)state.fallback[name]=previous.entries[name];
    });
    Object.keys(previous.fallback||{}).forEach(function(name){
      if(!state.fallback[name])state.fallback[name]=previous.fallback[name];
    });
  }
  var hydrationKey='pixaIPadHydrationV2:'+piProfile;
  var hydration=read(hydrationKey,{savedAt:0,pages:{}});
  var resolver=tmdb, hydrationTimer=0, hydrationHits=0, homeRebuilds=0;
  function remember(path,value){
    var encoded=JSON.stringify(value);
    if(!encoded||encoded.length>64000)return;
    hydration.pages[path]={at:Date.now(),value:value};
    if(!hydrationTimer)hydrationTimer=setTimeout(saveHydration,500);
  }
  function saveHydration(){
    clearTimeout(hydrationTimer);hydrationTimer=0;
    var keys=Object.keys(hydration.pages).sort(function(a,b){return hydration.pages[b].at-hydration.pages[a].at;});
    var used=0;
    keys.forEach(function(path,index){
      used+=JSON.stringify(hydration.pages[path]).length;
      if(index>=100||used>850000)delete hydration.pages[path];
    });
    hydration.savedAt=Date.now();
    try{localStorage.setItem(hydrationKey,JSON.stringify(hydration));}catch(error){}
  }
  window.addEventListener('pagehide',function(){if(hydrationTimer)saveHydration();});
  tmdb=function(path,done){
    var publicCatalogue=/^(discover\/|genre\/|watch\/providers\/|trending\/|collection\/|(?:movie|tv|person)\/\d+\/(?:images|recommendations|similar|combined_credits|credits))/;
    var identity=/^(?:movie|tv)\/\d+\/external_ids$/.test(path);
    if((!publicCatalogue.test(path)&&!identity)||path.length>1024)return resolver(path,done);
    var cached=hydration.pages[path];
    if(cached){
      hydrationHits++;done(null,cached.value);
      if(Date.now()-cached.at<86400000||!tmdbKey()||liteNativeIsolating())return;
    }
    var requested=performance.now();
    resolver(path,function(error,value){
      requests++;requestMs+=performance.now()-requested;
      if(!error&&value&&(!identity||/^tt[0-9]+$/.test(value.imdb_id||'')))
        remember(path,identity?{imdb_id:value.imdb_id}:value);
      if(!cached)done(error,value);
    });
  };
  function filmography(path,done){
    var cached=hydration.pages[path];
    if(cached){hydrationHits++;done(null,cached.value);}
    if(cached&&Date.now()-cached.at<86400000)return;
    resolver(path,function(error,data){
      if(!error&&data&&Array.isArray(data.cast)){
        function compact(row){
          return {id:row.id,media_type:row.media_type,title:row.title,name:row.name,
            release_date:row.release_date,first_air_date:row.first_air_date,poster_path:row.poster_path};
        }
        remember(path,{cast:data.cast.map(compact),crew:(data.crew||[]).map(compact)});
      }
      if(!cached)done(error,data);
    });
  }
  var holder=null, historySignature='', drawHistory=null;
  var fetchPage=piCollectionFetch;
  piCollectionFetch=function(path,done){
    var cached=piCollectionCache[path];
    if(cached&&Date.now()-cached.at>=86400000&&cached.value&&Array.isArray(cached.value.results)){
      done(null,cached.value);
      if(tmdbKey()&&!liteNativeIsolating())fetchPage(path,function(){});
      return;
    }
    fetchPage(path,done);
  };
  function read(key,fallback){
    try{return JSON.parse(localStorage.getItem(key)||'null')||fallback;}catch(error){return fallback;}
  }
  var transitions={}, localReadyMs=0, accountMs=null, requests=0, requestMs=0;
  function snapshotKey(key){
    var settings=pixaPolicy();
    return key+'|'+settings.languages.join(',')+'|'+settings.unknown+'|'+settings.baseline;
  }
  function snapshot(key,create){
    key=snapshotKey(key);
    if(Object.prototype.hasOwnProperty.call(state.entries,key))return state.entries[key];
    var value=create();
    if(key.indexOf('seeds:')===0)value=value.map(function(seed){
      var row=seed.row;
      return {signal:seed.signal,kind:seed.kind,metadata:{id:seed.metadata.id},row:{_id:row._id,name:row.name,type:row.type,piTMDB:row.piTMDB}};
    });
    if(Array.isArray(value)&&!value.length)return value;
    var keys=Object.keys(state.entries);
    if(keys.length>=140)delete state.entries[keys[0]];
    state.entries[key]=value;
    try{localStorage.setItem('pixaIPadDiscoverySnapshotV1',JSON.stringify(state));}catch(error){}
    return value;
  }
  function publishedTaste(){
    var index=snapshot('taste',function(){
      var profile=pixaExperience.profile();
      return {records:profile.records.filter(function(entry){return entry.metadata.names;}).slice(0,120).map(function(entry){
        return {metadata:{names:entry.metadata.names}};
      }),features:Array.from(profile.features.entries())};
    });
    return {records:index.records,features:new Map(index.features)};
  }
  function refreshHistory(){
    if(!holder||!holder.isConnected)return;
    var signature=libraryItems.map(function(row){
      return [row._id,row._mtime,row.piWatchedAt,(row.piHistory||[]).length].join(':');
    }).join('|');
    if(signature===historySignature)return;
    historySignature=signature;
    var old=holder.querySelector('.shelfRow'), offset=old?old.scrollLeft:0;
    holder.textContent='';drawHistory(holder);
    var rail=holder.querySelector('.shelfRow');
    if(rail)rail.pixaRestoreX=offset;
  }
  function attachHistory(root,render){
    holder=node('div','',root);drawHistory=render;historySignature=null;refreshHistory();
  }
  function librarySearch(header,dashboard,calendar,tab,restore){
    var tools=node('div','',header);tools.className='pixaIPadLibraryTools';
    var field=node('input','',tools);field.type='search';field.placeholder='Search this section';field.hidden=true;
    field.setAttribute('aria-label','Search Library section');
    var button=piButton(tools,'',toggle);button.setAttribute('aria-label','Search Library');
    button.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg>';
    button.setAttribute('aria-expanded','false');
    var results=node('div','',piLibraryPanel);results.hidden=true;results.className='pixaPersonalSearch';
    var scroll=0,timer;
    function toggle(){
      if(field.hidden){scroll=window.scrollY;field.hidden=false;button.setAttribute('aria-expanded','true');field.focus();}
      else close();
    }
    function close(){
      clearTimeout(timer);field.hidden=true;field.value='';button.setAttribute('aria-expanded','false');
      results.textContent='';results.hidden=true;restore();
      requestAnimationFrame(function(){window.scrollTo(0,scroll);});
    }
    Array.prototype.forEach.call(header.querySelectorAll('button[aria-pressed]'),function(control){
      control.addEventListener('click',function(){if(!field.hidden)close();},true);
    });
    field.onkeydown=function(event){if(event.key==='Escape')close();};
    field.oninput=function(){
      clearTimeout(timer);
      timer=setTimeout(function(){
        var query=field.value.trim().toLowerCase(), mode=tab();
        results.textContent='';results.hidden=!query;
        if(!query){restore();window.scrollTo(0,scroll);return;}
        dashboard.hidden=true;calendar.hidden=true;
        var rows=libraryItems.filter(function(record){
          return (mode==='liked'?record.piLiked:mode==='calendar'?Array.prototype.some.call(calendar.querySelectorAll('.piMediaCard'),function(card){
            return card.getAttribute('aria-label')===record.name;
          }):!record.removed&&!record.temp)&&String(record.name||'').toLowerCase().indexOf(query)>=0;
        });
        if(!rows.length){node('p','No matching titles.',results);return;}
        var rail=piRail(results,'Matching titles'), offset=0;
        function append(){
          rows.slice(offset,offset+18).forEach(function(row){piCard(rail,Object.assign({},row,{id:row._id}));});
          offset+=18;
        }
        append();rail.addEventListener('scroll',function(){
          if(offset<rows.length&&rail.scrollWidth-rail.scrollLeft-rail.clientWidth<150)append();
        },{passive:true});
      },150);
    };
  }
  // The bridge holds compressed data. Bound the decoded artwork resident in the DOM separately.
  var images=new Map(), pixels=0, observer=null, catalogueTimer=0, catalogue=null;
  var firstArtwork=0, loaded=0, highWater=0, mounted=0, removed=0, assignments=0, evictions=0;
  function release(image,state){
    if(!state.cost)return;
    pixels-=state.cost;state.cost=0;state.evicted=true;
    image.classList.add('piArtPending');
    image.removeAttribute('src');evictions++;
  }
  // Horizontal overflow clips a viewport observer. Warm up to two neighbouring cards.
  function warmShelf(target){
    var card=target.closest('.piMediaCard'), rail=card&&card.parentNode;
    if(!rail||!rail.classList.contains('shelfRow')||liteNativeIsolating())return;
    var visible=rail.getBoundingClientRect();
    if(visible.bottom<0||visible.top>innerHeight)return;
    var bounds=card.getBoundingClientRect();
    if(bounds.right<=visible.left||bounds.left>=visible.right||
      bounds.right<=0||bounds.left>=innerWidth)return;
    var neighbour=card.nextElementSibling;
    for(var count=0;neighbour&&count<2;count++,neighbour=neighbour.nextElementSibling){
      if(!neighbour.classList.contains('piMediaCard'))break;
      var image=neighbour.querySelector('img');
      if(image&&image.piEnqueuePoster)image.piEnqueuePoster(true);
    }
  }
  function trimArtwork(pressure){
    if(pressure){piWarmPosters.clear();piWarmPostersSize=0;}
    images.forEach(function(state,image){
      if(!image.isConnected){
        if(observer)observer.unobserve(image);
        pixels-=state.cost;images.delete(image);removed++;
      }else if(!state.visible&&pressure){
        release(image,state);
      }
    });
  }
  function watch(image,url){
    if(!observer&&window.IntersectionObserver){
      observer=new IntersectionObserver(function(entries){
        entries.forEach(function(entry){
          var target=entry.target,state=images.get(target);
          if(!state)return;
          state.visible=entry.isIntersecting;
          if(state.visible&&state.evicted)artwork(target,state.url);
        });
        trimArtwork(false);
      },{rootMargin:'80px'});
    }
    var state=images.get(image);
    if(!state){
      var bounds=image.getBoundingClientRect();
      state={url:url,visible:bounds.bottom>0&&bounds.top<innerHeight&&bounds.width>0,cost:0,evicted:false};
      images.set(image,state);mounted++;
      if(observer)observer.observe(image);
    }
    return state;
  }
  function track(image){
    if(!image.pixaArtURL||!image.naturalWidth||!image.isConnected)return;
    var state=watch(image,image.pixaArtURL);
    pixels-=state.cost;
    state.evicted=false;
    state.cost=image.naturalWidth*image.naturalHeight*4;
    pixels+=state.cost;
    image.classList.remove('piArtPending');
    loaded++;if(!firstArtwork)firstArtwork=performance.now();
    highWater=Math.max(highWater,pixels);

  }
  function artwork(image,url){
    if(!url)return;
    if(!piPoster(url)){image.src=url;return;}
    url=url.replace(/\/t\/p\/(?:original|w1280)\//,'/t/p/w780/');
    var state=watch(image,url);
    state.url=url;
    if(state.loading||(!state.evicted&&state.cost&&image.pixaArtURL===url))return;
    state.evicted=false;state.loading=true;image.pixaArtURL=url;
    image.addEventListener('load',function(){track(image);},{once:true});
    piArtJobs.push({image:image,run:function(done){
      piThumbnail(url,function(source){
        state.loading=false;
        if(image.isConnected&&state.url===url&&image.getAttribute('src')!==source){image.src=source;assignments++;}
        done();
      });
    }});
    piArtPump();
  }
  function lazyArtwork(image,url){
    var state=watch(image,url);if(state.cost&&image.pixaArtURL===url)return;state.evicted=true;
    if(state.visible||!observer)artwork(image,url);
  }
  function persistCatalogue(data){
    catalogue=data;
    if(catalogueTimer)return;
    catalogueTimer=setTimeout(saveCatalogue,350);
  }
  function saveCatalogue(){
    clearTimeout(catalogueTimer);catalogueTimer=0;
    if(!catalogue)return;
    try{localStorage.setItem('piCollectionPagesV1',JSON.stringify(catalogue));}catch(error){}
  }
  window.addEventListener('pagehide',saveCatalogue);
  document.addEventListener('visibilitychange',function(){if(document.hidden)saveCatalogue();});
  function homePolicy(){
    var settings=pixaSettings();
    return ['region','releaseRegion','languages','unknownLanguage','excludedGenres','productionRegions','baseline',
      'providers','networks','indiaProviders','homeCollections','seasonalSpotlights','macIntelligentHomeOrder','homeHidden',
      'useHistory','useLikes','useLibrary','useProgress','genres','hideWatched'].map(function(key){
      return settings[key]&&settings[key].value;
    });
  }
  function diagnostics(cache,pending,config){
    var movies=0,episodes=0,events=0,oldest='',latest='';
    libraryItems.forEach(function(row){
      if(row.type==='movie'&&(row.piWatched||piIsWatched(row)))movies++;
      if(row.type==='series')episodes+=pixaProgress.historyEpisodes(row).length;
      (row.piHistory||[]).forEach(function(event){
        if(!event.at)return;
        events++;if(!oldest||event.at<oldest)oldest=event.at;if(event.at>latest)latest=event.at;
      });
    });
    var cloud=null;
    if(config&&config.origin&&config.owner){
      var sync=read('piSync:'+config.origin+':'+config.owner,{});
      cloud={last:sync.last||null,downloaded:sync.received||0,uploaded:sync.uploaded||0};
    }
    return {version:7, artworkCache:cache, artwork:{mounted:mounted,removed:removed,assignments:assignments,
      evictions:evictions,loads:loaded,trackedBytes:pixels,peakTrackedBytes:highWater,firstArtworkMs:firstArtwork},
      transitions:transitions,home:{presentation:pixaHomePresentation.stats(),nativeSetupMs:window.pixaNativeSetupMs||null,
        webNavigationMs:Math.round(performance.timing.domInteractive-performance.timing.navigationStart),
        accountMs:accountMs,catalogueRequests:requests,catalogueRequestMs:requestMs,rebuilds:homeRebuilds,localReadyMs:localReadyMs,snapshotAt:hydration.savedAt,catalogueHits:hydrationHits},
      history:{titles:libraryItems.length,watchedMovies:movies,explicitWatchedEpisodes:episodes,events:events,oldest:oldest,latest:latest},
      navigation:{staleTitles:typeof pixaStaleTitles==='number'?pixaStaleTitles:0},
      journalWriteOrSyncErrors:pixaJournal.faults(),sync:cloud,pendingUploads:pending?Object.keys(pending).length:null};
  }
  return {warmShelf:warmShelf,phase:function(name){
    var now=performance.now(), start=transitions[name+'Started'];
    if(start!=null){transitions[name+'Ms']=Math.round(now-start);delete transitions[name+'Started'];}
    else transitions[name+'Started']=now;
  },accountReady:function(ms){accountMs=ms;},filmography:filmography,diagnostics:diagnostics,rebuiltHome:function(){homeRebuilds++;},fresh:function(key){return !!state.entries[snapshotKey(key)];},localReady:function(ms){localReadyMs=ms;},cached:function(key){var name=snapshotKey(key);return state.entries[name]||(state.fallback||{})[name];},metrics:function(){return {localReadyMs:localReadyMs,firstArtworkMs:firstArtwork,imagesLoaded:loaded,trackedDecodedBytes:pixels,peakTrackedDecodedBytes:highWater};},period:period,read:read,artwork:artwork,lazyArtwork:lazyArtwork,track:track,trimArtwork:trimArtwork,persistCatalogue:persistCatalogue,homePolicy:homePolicy,snapshot:snapshot,publishedTaste:publishedTaste,attachHistory:attachHistory,refreshHistory:refreshHistory,librarySearch:librarySearch};
})();
