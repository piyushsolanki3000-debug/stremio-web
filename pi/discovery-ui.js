function litePreferEnglishAudio(){return !pref('pixaDisableEnglishAudio',false);}
function pixaSelectBrowserAudio(){
  var record=playingRecord, tracks=v.audioTracks;
  if(!record||record.native||record.pixaAudioSelected||!tracks||!litePreferEnglishAudio())return;
  var selected=Array.prototype.find.call(tracks,function(track){return track.enabled;});
  if(selected&&pixaDiscovery.englishAudio(selected.language)){record.pixaAudioSelected=true;return;}
  var english=Array.prototype.find.call(tracks,function(track){return pixaDiscovery.englishAudio(track.language);});
  if(!english)return;
  record.pixaAudioSelected=true;
  english.enabled=true;
  Array.prototype.forEach.call(tracks,function(track){if(track!==english)track.enabled=false;});
}
if(typeof pixaLegacyPlayback==='undefined'){
  v.addEventListener('loadedmetadata',pixaSelectBrowserAudio);
  if(v.audioTracks&&v.audioTracks.addEventListener)v.audioTracks.addEventListener('addtrack',pixaSelectBrowserAudio);
}
function pixaSettings(){return pref('pixaDiscoveryV1',{})||{};}
function pixaSetting(key,fallback){
  var entry=pixaSettings()[key];
  return entry&&Object.prototype.hasOwnProperty.call(entry,'value')?entry.value:fallback;
}
function pixaSet(key,value,refresh){
  var settings=pixaSettings();
  settings[key]={value:value,at:new Date().toISOString()};
  putPref('pixaDiscoveryV1',settings);
  if(/^(region|releaseRegion|languages|unknownLanguage|excludedGenres|productionRegions)$/.test(key))pixaInvalidateDiscovery();
  if(refresh!==false)piRefreshPersonal();
}
function pixaInvalidateDiscovery(){
  if(typeof pixaDynamicPanel!=='undefined'&&pixaDynamicPanel)pixaDynamicPanel.textContent='';
  if(typeof pixaHub!=='undefined'&&pixaHub){
    pixaHub.generation++;pixaHub.panel.hidden=true;
  }
  discoverFeedTime=0;discoverLoaded=false;
}
function pixaRegion(){return pixaSetting('region','US');}
function pixaPolicy(){
  var languages=pixaDiscovery.codes(pixaSetting('languages',pref('piLanguages','en')),/^[a-z]{2}$/);
  var settings=pixaSettings(), excluded=Object.create(null);
  Object.keys(settings).forEach(function(key){
    if(key.indexOf('seed:')===0&&settings[key].value)excluded[key.slice(5)]=true;
  });
  return {languages:languages.length?languages:['en'],excluded:excluded,
    unknown:pixaSetting('unknownLanguage',false),baseline:pixaSetting('baseline',''),
    excludedGenres:pixaDiscovery.codes(pixaSetting('excludedGenres',''),/^\d+$/)};
}
var pixaLanguageMemo;
function pixaLanguageCache(){
  return pixaLanguageMemo||(pixaLanguageMemo=pref('pixaOriginalLanguages',{})||{});
}
var pixaSeedLookups=Object.create(null),pixaSeedLookupCount=0,pixaSeedRefresh;
function pixaRecoverSeedLanguages(){
  if(!tmdbKey()||liteNativeIsolating())return;
  var known=pixaLanguageCache();
  libraryItems.filter(function(row){
    return !row.piOriginalLanguage&&!known[row._id]&&!pixaSeedLookups[row._id]&&
      (row.piLiked||piIsWatched(row)||!row.removed&&!row.temp||row.state&&row.state.timeOffset>=120000);
  }).slice(0,Math.max(0,4-pixaSeedLookupCount)).forEach(function(row){
    pixaSeedLookups[row._id]=true;pixaSeedLookupCount++;
    var media={id:row._id,type:row.type};
    tmdbFind(media,function(error,result){
      if(!error&&result&&result.original_language)remember(result);
      else if(!error&&result&&result.id)tmdb(piKind(media)+'/'+result.id,function(failure,record){
        if(!failure&&record)remember(record);
      });
    });
    function remember(record){
      pixaRememberLanguage(row._id,record.original_language);
      clearTimeout(pixaSeedRefresh);
      pixaSeedRefresh=setTimeout(piRefreshPersonal,250);
    }
  });
}
function pixaRememberLanguage(id,language){
  if(!piIdentifier(id)||!/^[a-z]{2}$/.test(language||''))return;
  var saved=pixaLanguageCache();
  if(saved[id]===language)return;
  delete saved[id];saved[id]=language;
  var keys=Object.keys(saved);
  if(keys.length>400)delete saved[keys[0]];
  putPref('pixaOriginalLanguages',saved);
}
function pixaSeedWeight(row,policy){
  return pixaDiscovery.signal(row,row.piOriginalLanguage||pixaLanguageCache()[row._id],policy);
}
function pixaHiddenWatched(row){
  // A series can have newly available episodes even after its last session completed.
  return row.type==='movie'&&pixaSetting('hideWatched',pref('hideCompleted',true))&&piIsWatched(row);
}
function pixaCatalogue(kind,id,network){
  var selected=typeof pixaHub!=='undefined'&&pixaHub;
  if(!selected)return;
  var generation=++selected.generation, page=1, seen=Object.create(null), busy=false;
  selected.grid.textContent='';selected.more.hidden=false;
  function load(){
    if(busy)return;
    busy=true;selected.more.disabled=true;
    var ranked=selected.sort.value==='recommended';
    var order=ranked?'popularity.desc':selected.sort.value;
    var base=selected.rule?
      'discover/'+kind+'?'+selected.rule[2]+'&page='+page:
      pixaDiscovery.query(kind,selected.region||pixaRegion(),id,network,order,selected.genre.value,page);
    if(selected.sort.value==='vote_average.desc')base+='&vote_count.gte=100';
    if(selected.recents.checked){
      var dates=new Date(), monthAgo=new Date(dates.getTime()-30*86400000);
      var field=kind==='tv'?'air_date':'primary_release_date';
      base+='&'+field+'.gte='+monthAgo.toISOString().slice(0,10)+'&'+field+'.lte='+dates.toISOString().slice(0,10);
    }
    var policy=pixaPolicy();
    if(policy.languages.length===1&&!policy.unknown)base+='&with_original_language='+policy.languages[0];
    piCollectionFetch(base,function(error,result){
      if(generation!==selected.generation)return;
      if(error){busy=false;selected.more.disabled=false;selected.more.textContent='Retry';return;}
      var rows=(result.results||[]).filter(function(row){return pixaDiscovery.eligible(row.original_language,policy.languages,policy.unknown);});
      if(!network&&!selected.rule){
        pixaIncludedTitles(rows,kind,selected.region||pixaRegion(),id,render,
          function(){return generation===selected.generation;});
      }else render(rows);
      function render(rows){
      busy=false;selected.more.disabled=false;
      var titles=rows.map(function(row){
        var title=piTitle(row,kind);
        title.genres=(tmdbGenreLists[kind==='tv'?'series':'movie']||[]).filter(function(genre){
          return (row.genre_ids||[]).indexOf(genre.id)>=0;
        }).map(function(genre){return genre.name;});
        return title;
      });
      if(ranked)titles=piRank(titles.filter(function(title){
        return !pixaSetting('dismissed:'+title.id,false)&&!libraryItems.some(function(row){
          return (row._id===title.id||String(row.piTMDB)===piTMDBID(title))&&
            (pixaHiddenWatched(row)||piPreference(row)==='disliked');
        });
      }),libraryItems.filter(function(row){return piKind(row)===kind;}));
      titles.forEach(function(title){
        if(seen[title.id])return;
        seen[title.id]=true;piCard(selected.grid,title,ranked?'recommend':null);
      });
      pixaFilterCatalogue();
      selected.more.hidden=page>=Math.min(Number(result.total_pages)||1,500);
      selected.more.textContent='Show more';
      selected.status.textContent=Object.keys(seen).length?'':'No titles with these filters.';
      page++;piRequestGrid();
      }
    });
  }
  selected.more.onclick=load;load();
}
function pixaOpenHub(entry,network){
  if(!pixaHub)return;
  show('discover');
  pixaHub.panel.hidden=false;
  pixaHub.rule=entry.rule||null;pixaHub.region=entry.region||pixaRegion();
  pixaHub.search.value='';
  pixaHub.title.textContent=entry.name;
  el('discoverHighlights').hidden=true;el('discoverCatalog').hidden=true;
  pixaHub.status.textContent=entry.rule?'Catalogue from TMDB':network?'Original network catalogue · TMDB':'Availability via TMDB and JustWatch · '+pixaHub.region;
  pixaHub.kind.hidden=network||!!entry.rule;pixaHub.kind.value=entry.rule?entry.rule[1]:network?'tv':'movie';
  pixaHub.reload=function(){pixaCatalogue(pixaHub.kind.value,entry.id,network);};
  pixaHub.reload();
  pixaHub.panel.scrollIntoView();
}
var pixaProviderCache=Object.create(null);
function pixaProviders(done,requestedRegion){
  var region=requestedRegion||pixaRegion(), key=tmdbKey();
  if(!key)return done([]);
  var cached=pixaProviderCache[region];
  if(cached){if(cached.rows)done(cached.rows);else cached.wait.push(done);return;}
  cached=pixaProviderCache[region]={wait:[done]};
  var rows=[], pending=2, failed=false;
  ['movie','tv'].forEach(function(kind){
    tmdb('watch/providers/'+kind+'?watch_region='+region,function(error,data){
      if(error)failed=true;
      (data&&data.results||[]).forEach(function(row){
        if(!rows.some(function(entry){return entry.id===row.provider_id;}))
          rows.push({id:row.provider_id,name:row.provider_name,region:region,logo:row.logo_path});
      });
      if(--pending)return;
      if(rows.length||!failed)cached.rows=rows;
      else delete pixaProviderCache[region];
      cached.wait.forEach(function(callback){callback(rows);});
    });
  });
}
// Discover's monetization and provider filters do not identify the specific offer.
var pixaOfferQueue=[],pixaOfferActive=0;
function pixaDrainOffers(){
  while(!liteNativeIsolating()&&pixaOfferActive<3&&pixaOfferQueue.length){
    var job=pixaOfferQueue.shift();
    if(!job.active())continue;
    pixaOfferActive++;
    run(job);
  }
  function run(job){
    piCollectionFetch(job.path,function(error,data){
      pixaOfferActive--;
      if(job.active())job.complete(!error&&pixaDiscovery.included(data,job.region,job.id));
      pixaDrainOffers();
    });
  }
}
function pixaIncludedTitles(rows,kind,region,id,done,active){
  if(!rows.length)return done([]);
  var remaining=rows.length, confirmed=Object.create(null);
  rows.forEach(function(row){
    pixaOfferQueue.push({path:kind+'/'+row.id+'/watch/providers',region:region,id:id,active:active,
      complete:function(included){
        if(included)confirmed[row.id]=true;
        if(--remaining===0)done(rows.filter(function(item){return confirmed[item.id];}));
      }});
  });
  pixaDrainOffers();
}
function pixaSelectedProviders(rows){
  var defaults=/^(Netflix|HBO Max|Max|Disney(?: Plus|\+)|Hulu|(?:Amazon )?Prime Video|Apple TV(?: Plus|\+)?|Paramount(?: Plus|\+)|Peacock(?: Premium)?|AMC\+|Starz)$/i;
  var list=pixaSetting('providers',null);
  return rows.filter(function(entry){return list?list.indexOf(String(entry.id))>=0:defaults.test(entry.name);}).slice(0,10);
}
function pixaHomeShelves(root){
  function order(){
    var hidden=pixaSetting('homeHidden',[]), order=pixaSetting('homeOrder',[]);
    Array.prototype.slice.call(root.children).forEach(function(shelf){
      shelf.hidden=hidden.indexOf(shelf.getAttribute('data-shelf'))>=0;
    });
    order.forEach(function(title){
      Array.prototype.slice.call(root.children).forEach(function(shelf){
        if(shelf.getAttribute('data-shelf')===title)root.appendChild(shelf);
      });
    });
  }
  if(pixaSetting('homeCollections',true)){
    var collection=piPersonalCollections()[0];
    if(collection)piFill(piRail(root,'Personalised Picks'),collection.kind,collection.path,true,true);
  }
  if(tmdbKey()&&typeof pixaNetworks!=='undefined')pixaNetworks.filter(function(entry){
    return pixaSetting('networks',[]).indexOf(entry.id)>=0;
  }).forEach(function(entry){
    var rail=piRail(root,entry.name+' · Network');
    piButton(rail.parentNode.querySelector('h2'),'See All',function(){pixaOpenHub(entry,true);});
    piFill(rail,'tv',pixaDiscovery.query('tv',pixaRegion(),entry.id,true).replace(/&page=1$/,''),false,true);
  });
  order();
  var first=root.firstChild;
  if(!tmdbKey())return;
  pixaProviders(function(rows){
    if(root.firstChild!==first)return;
    pixaSelectedProviders(rows).forEach(function(entry){
      var rail=piRail(root,entry.name);
      piButton(rail.parentNode.querySelector('h2'),'See All',function(){pixaOpenHub(entry,false);});
      piFill(rail,'movie',pixaDiscovery.query('movie',pixaRegion(),entry.id,false).replace(/&page=1$/,''),false,true);
    });
    order();
  });
}
function pixaPersonalRow(parent,name,items){
  if(!items.length)return;
  var rail=piRail(parent,name), visible=0;
  function append(){
    items.slice(visible,visible+18).forEach(function(row){
      piCard(rail,Object.assign({},row,{id:row._id,quickResume:false}));
    });
    visible+=18;
  }
  append();
  if(items.length>18)piButton(rail.parentNode.querySelector('h2'),'See All',function(){
    rail.classList.toggle('piPosterGrid');
    if(visible<items.length){
      var more=piButton(rail.parentNode,'Show more titles',function(){append();if(visible>=items.length)more.remove();});
    }
  });
}
function pixaLibraryRows(parent){
  var saved=libraryItems.filter(function(row){return !row.removed&&!row.temp;});
  var active=typeof piLibraryFilter!=='undefined'&&piLibraryFilter.value;
  if(active){node('h3','Added to Library',parent);return;}
  pixaPersonalRow(parent,'Added to Library',saved);
  if(typeof pixaDashboardReady==='undefined')return;
  if(typeof pixaNewEpisodeRows!=='undefined')pixaPersonalRow(parent,'New Episodes in Your Library',pixaNewEpisodeRows);
  pixaPersonalRow(parent,'Your Favourites',libraryItems.filter(function(row){return row.piLiked;}));
  pixaPersonalRow(parent,'Saved but Not Started',saved.filter(function(row){
    return !piIsWatched(row)&&!(row.state&&row.state.timeOffset>=120000);
  }));
  pixaPersonalRow(parent,'Recently Watched',libraryItems.filter(piViewingDate).slice().sort(function(a,b){
    return piViewingDate(b).localeCompare(piViewingDate(a));
  }));
  pixaPersonalRow(parent,'Worth Watching Again',saved.filter(function(row){return row.piLiked&&piIsWatched(row);}));
  pixaPersonalRow(parent,'Rediscover Your Library',saved.filter(function(row){
    return Date.now()-Date.parse(row._mtime||row._ctime)>90*86400000;
  }));
}
var pixaReleaseCache=Object.create(null),pixaNewEpisodeRows=[];
function pixaCalendar(){
  var page=el('pixaCalendar');
  page.hidden=false;page.textContent='';
  node('h3','Personal Release Calendar',page);
  piButton(page,'Close calendar',function(){page.hidden=true;});
  var holder=node('div','',page), tasks=libraryItems.filter(function(row){return !row.removed&&!row.temp;}).slice(0,24);
  if(!tasks.length){node('p','Save titles to see scheduled releases here.',holder);return;}
  var cursor=0, results=[], remaining=tasks.length, today=new Date().toISOString().slice(0,10);
  function next(){
    if(page.hidden||!holder.isConnected||cursor>=tasks.length)return;
    var row=tasks[cursor++];
    var media={id:row._id,type:row.type};
    tmdbFind(media,function(error,match){
      if(error||!match||!match.id)return complete(error);
      var path=piKind(media)+'/'+match.id+(row.type==='movie'?'?append_to_response=release_dates':'');
      var cached=pixaReleaseCache[path];
      if(cached&&Date.now()-cached.at<900000)return complete(null,cached.record);
      tmdb(path,function(failure,record){
        if(!failure&&record){
          if(Object.keys(pixaReleaseCache).length>=30)delete pixaReleaseCache[Object.keys(pixaReleaseCache)[0]];
          pixaReleaseCache[path]={at:Date.now(),record:record};
        }
        complete(failure,record);
      });
    });
    function complete(error,record){
      if(!error&&record&&record.id){
        var region=pixaSetting('releaseRegion',pixaRegion());
        var dates=record.release_dates&&record.release_dates.results||[];
        var local=dates.filter(function(item){return item.iso_3166_1===region;})[0];
        var upcoming=record.next_episode_to_air, recent=record.last_episode_to_air;
        if(row.type==='series'&&recent&&recent.air_date&&recent.air_date<=today&&
           Date.parse(today)-Date.parse(recent.air_date)<=14*86400000&&
           (!row.piEpisodes||row.piEpisodes[row._id+':'+recent.season_number+':'+recent.episode_number]!==true)&&
           !(row.state&&row.state.lastWatched&&row.state.lastWatched.slice(0,10)>=recent.air_date)){
          results.push({date:recent.air_date,row:row,recent:true});
        }
        var fields=row.type==='series'?[upcoming&&upcoming.air_date]:
          (local?local.release_dates.map(function(item){return String(item.release_date).slice(0,10);}):[]);
        fields=fields.filter(function(date){return typeof date==='string'&&date>=today;}).sort().slice(0,1);
        fields.forEach(function(date){
          if(typeof date==='string'&&date>=today)results.push({date:date,row:row});
        });
      }
      if(--remaining===0&&holder.isConnected){
        pixaNewEpisodeRows=results.filter(function(item){return item.recent;}).map(function(item){return item.row;});
        piRenderLibraryExtras();
        results.sort(function(a,b){return a.date.localeCompare(b.date);});
        var last='';
        results.forEach(function(item){
          var days=(Date.parse(item.date)-Date.parse(today))/86400000;
          var bucket=item.recent?'Recently Aired · Not Marked Watched':days===0?'Today':days<7?'This Week':days<14?'Next Week':'Later';
          if(bucket!==last){node('h4',bucket,holder);last=bucket;}
          piButton(holder,item.date+' · '+item.row.name,function(){detail(Object.assign({},item.row,{id:item.row._id}));});
        });
        if(!results.length)node('p','No scheduled releases found in the saved titles checked.',holder);
      }
      next();
    }
  }
  next();next();
}

var pixaDashboardReady=true;
var pixaContent=piSettingsCard('Content Preferences');
function pixaInput(parent,label,value,handler){
  var input=node('input','',node('label',label+' ',parent));
  input.setAttribute('aria-label',label);input.value=value;
  input.onchange=function(){handler(input.value.trim());};
  return input;
}
function pixaCheck(parent,label,value,handler){
  var box=node('input','',node('label',label+' ',parent));box.type='checkbox';box.checked=value;
  box.onchange=function(){handler(box.checked);};return box;
}
pixaInput(pixaContent,'Catalogue region',pixaRegion(),function(value){
  value=value.toUpperCase();if(/^[A-Z]{2}$/.test(value))pixaSet('region',value);
});
pixaInput(pixaContent,'Release region',pixaSetting('releaseRegion',pixaRegion()),function(value){
  value=value.toUpperCase();if(/^[A-Z]{2}$/.test(value))pixaSet('releaseRegion',value);
});
pixaInput(pixaContent,'Recommendation languages',pref('piLanguages','en'),function(value){
  pixaSet('languages',pixaDiscovery.codes(value.toLowerCase(),/^[a-z]{2}$/).join(',')||'en');
});
pixaInput(pixaContent,'Preferred genres',pref('piGenres',''),function(value){pixaSet('genres',value.slice(0,200));});
pixaInput(pixaContent,'Excluded TMDB genre IDs',pixaSetting('excludedGenres',''),function(value){
  pixaSet('excludedGenres',pixaDiscovery.codes(value,/^\d+$/).join(','));
});
pixaInput(pixaContent,'Preferred production regions',pixaSetting('productionRegions',''),function(value){
  pixaSet('productionRegions',pixaDiscovery.codes(value.toUpperCase(),/^[A-Z]{2}$/).join(','));
});
pixaCheck(pixaContent,'Allow unknown original languages',pixaSetting('unknownLanguage',false),function(value){pixaSet('unknownLanguage',value);});
pixaCheck(pixaContent,'Hide completed movies in recommendations',pref('hideCompleted',true),function(value){
  pixaSet('hideWatched',value);
});
pixaCheck(pixaContent,'Show Indian services in provider browser',pixaSetting('indiaProviders',false),function(value){pixaSet('indiaProviders',value);});
pixaCheck(pixaContent,'Show personalised Home collections',pixaSetting('homeCollections',true),function(value){pixaSet('homeCollections',value);});
var pixaHomeSettings=node('div','',pixaContent);
function pixaRenderHomeSettings(){
  var defaultOrder=['Popular Movies','Top Rated Movies','Popular TV Shows','Top Rated TV Shows',
    'Recently Released Movies','Recently Aired TV Shows','Recently Watched Movies','Recently Watched TV Shows',
    'Recommended for You Movies','Recommended for You TV Shows','Personalised Picks'];
  var order=pixaSetting('homeOrder',defaultOrder).slice(), hidden=pixaSetting('homeHidden',[]).slice();
  Array.prototype.forEach.call(el('homeCatalogs').querySelectorAll('[data-shelf]'),function(shelf){
    var title=shelf.getAttribute('data-shelf');if(order.indexOf(title)<0)order.push(title);
  });
  pixaHomeSettings.textContent='';
  node('h4','Home sections',pixaHomeSettings);
  order.forEach(function(title,index){
    var line=node('div','',pixaHomeSettings);
    pixaCheck(line,title,hidden.indexOf(title)<0,function(shown){
      hidden=hidden.filter(function(item){return item!==title;});if(!shown)hidden.push(title);
      pixaSet('homeHidden',hidden);pixaRenderHomeSettings();
    });
    [-1,1].forEach(function(delta){
      if(!order[index+delta])return;
      piButton(line,delta<0?'Move up':'Move down',function(){
        var other=order[index+delta];order[index+delta]=title;order[index]=other;
        pixaSet('homeOrder',order);pixaRenderHomeSettings();
      });
    });
  });
  piButton(pixaHomeSettings,'Restore default Home',function(){
    pixaSet('homeOrder',defaultOrder,false);pixaSet('homeHidden',[]);pixaRenderHomeSettings();
  });
}
var pixaProviderSettings=node('div','',pixaContent);
pixaContent.piRender=function(){
  pixaRenderHomeSettings();pixaProviderSettings.textContent='';
  var current={
    'Catalogue region':pixaRegion(),
    'Release region':pixaSetting('releaseRegion',pixaRegion()),
    'Recommendation languages':pixaSetting('languages',pref('piLanguages','en')),
    'Preferred genres':pixaSetting('genres',pref('piGenres','')),
    'Excluded TMDB genre IDs':pixaSetting('excludedGenres',''),
    'Preferred production regions':pixaSetting('productionRegions','')
  };
  Object.keys(current).forEach(function(label){
    var field=pixaContent.querySelector('input[aria-label="'+label+'"]');
    if(field)field.value=current[label];
  });
  var saved=pixaSettings();
  var exclusions=Object.keys(saved).filter(function(key){return /^(seed|dismissed):/.test(key)&&saved[key].value;});
  if(exclusions.length){
    node('h4','Recommendation exclusions',pixaProviderSettings);
    exclusions.forEach(function(key){
      var name=saved[key].value===true?key.split(':').slice(1).join(':'):String(saved[key].value);
      piButton(pixaProviderSettings,'Undo · '+name,function(){pixaSet(key,false);pixaContent.piRender();});
    });
  }
  node('h4','Preferred television networks',pixaProviderSettings);
  var networks=pixaSetting('networks',[]);
  pixaNetworks.forEach(function(entry){
    pixaCheck(pixaProviderSettings,entry.name,networks.indexOf(entry.id)>=0,function(on){
      networks=networks.filter(function(id){return id!==entry.id;});
      if(on)networks.push(entry.id);pixaSet('networks',networks);
    });
  });
  node('h4','Preferred streaming services',pixaProviderSettings);
  var group=node('div','',pixaProviderSettings);
  pixaProviders(function(rows){
    if(!group.isConnected)return;
    var selected=pixaSelectedProviders(rows).map(function(row){return String(row.id);});
    rows.slice(0,60).forEach(function(entry){
      pixaCheck(group,entry.name,selected.indexOf(String(entry.id))>=0,function(on){
        selected=selected.filter(function(id){return id!==String(entry.id);});
        if(on)selected.push(String(entry.id));pixaSet('providers',selected);
      });
    });
  });
};

var pixaDiscoverSwitch=el('discoverCatalogButton').parentNode;
var pixaServicePanel=node('section','',el('discover'));
pixaServicePanel.hidden=true;
var pixaServiceButtons=node('div','',pixaServicePanel);
var pixaProviderPanel=node('section','',pixaServicePanel);
var pixaProviderTitle=node('h2','',pixaProviderPanel);
var pixaProviderStatus=node('p','Select a service or network.',pixaProviderPanel);
var pixaType=node('select','',pixaProviderPanel);
node('option','Movies',pixaType).value='movie';node('option','TV Shows',pixaType).value='tv';
var pixaSort=node('select','',pixaProviderPanel);
node('option','TMDB popularity',pixaSort).value='popularity.desc';
node('option','Top rated on TMDB',pixaSort).value='vote_average.desc';
node('option','Recommended for You',pixaSort).value='recommended';
var pixaGenre=node('select','',pixaProviderPanel);
node('option','All genres',pixaGenre).value='';
[['Action',28],['Comedy',35],['Drama',18],['Documentary',99]].forEach(function(row){node('option',row[0],pixaGenre).value=row[1];});
var pixaRecents=pixaCheck(pixaProviderPanel,'Recent releases or airings',false,function(){if(pixaHub.reload)pixaHub.reload();});
var pixaCatalogueSearch=node('input','',node('label','Filter loaded catalogue titles ',pixaProviderPanel));
pixaCatalogueSearch.type='search';
pixaCatalogueSearch.oninput=pixaFilterCatalogue;
function pixaFilterCatalogue(){
  var query=pixaCatalogueSearch.value.trim().toLowerCase();
  Array.prototype.forEach.call(pixaHubGrid.querySelectorAll('.piMediaCard'),function(card){
    card.hidden=!!query&&(card.getAttribute('aria-label')||'').toLowerCase().indexOf(query)<0;
  });
}
var pixaHubGrid=node('div','',pixaProviderPanel);pixaHubGrid.className='piPosterGrid';
var pixaHubMore=piButton(pixaProviderPanel,'Show more',function(){});pixaHubMore.hidden=true;
var pixaHub={panel:pixaServicePanel,title:pixaProviderTitle,status:pixaProviderStatus,
  kind:pixaType,sort:pixaSort,genre:pixaGenre,recents:pixaRecents,grid:pixaHubGrid,more:pixaHubMore,search:pixaCatalogueSearch,generation:0};
[pixaType,pixaSort,pixaGenre].forEach(function(input){input.onchange=function(){if(pixaHub.reload)pixaHub.reload();};});
var pixaNetworks=[{id:49,name:'HBO'},{id:4,name:'BBC One'},{id:88,name:'FX'},{id:2,name:'ABC'},
  {id:6,name:'NBC'},{id:16,name:'CBS'},{id:19,name:'FOX'},{id:174,name:'AMC'}];
function pixaOpenServices(){
  pixaServicePanel.hidden=false;pixaServiceButtons.textContent='';
  el('discoverHighlights').hidden=true;el('discoverCatalog').hidden=true;
  node('h3','Streaming services · '+pixaRegion(),pixaServiceButtons);
  var target=node('div','',pixaServiceButtons);
  pixaProviders(function(rows){
    if(!target.isConnected)return;
    if(!rows.length){node('p','Provider list unavailable.',target);return;}
    rows.forEach(function(entry){
      if(!pixaSetting('indiaProviders',false)&&/jio|zee5|sonyliv|aha|shemaroo/i.test(entry.name))return;
      piButton(target,entry.name,function(){pixaOpenHub(entry,false);});
    });
  });
  if(pixaSetting('indiaProviders',false)&&pixaRegion()!=='IN'){
    node('h3','Streaming services · IN',pixaServiceButtons);
    var india=node('div','',pixaServiceButtons);
    pixaProviders(function(rows){
      if(!india.isConnected)return;
      rows.slice(0,60).forEach(function(entry){piButton(india,entry.name,function(){pixaOpenHub(entry,false);});});
    },'IN');
  }
  node('h3','Original television networks',pixaServiceButtons);
  pixaNetworks.forEach(function(entry){piButton(pixaServiceButtons,entry.name,function(){pixaOpenHub(entry,true);});});
  pixaServicePanel.scrollIntoView();
}
piButton(pixaDiscoverSwitch,'Streaming Services',pixaOpenServices);
['discoverCatalogButton','discoverHighlightsButton'].forEach(function(id){
  if(el(id))el(id).addEventListener('click',function(){pixaServicePanel.hidden=true;pixaHub.generation++;});
});
var pixaDynamicPanel=node('section','',el('discoverCatalog'));
el('discoverCatalog').insertBefore(pixaDynamicPanel,el('discoverCatalog').firstChild);
el('discoverCatalogButton').addEventListener('click',function(){
  if(pixaDynamicPanel.children.length||!tmdbKey())return;
  var rules=[
    ['Critically Acclaimed Thrillers','movie','with_genres=53&vote_average.gte=7&vote_count.gte=250'],
    ['British Crime and Mystery','tv','with_origin_country=GB&with_genres=80,9648'],
    ['Movies Under 90 Minutes','movie','with_runtime.lte=90&vote_count.gte=100'],
    ['Science Fiction Essentials','movie','with_genres=878&vote_count.gte=300'],
    ['Documentaries','tv','with_genres=99&vote_count.gte=50'],
    ['Hollywood Classics','movie','with_origin_country=US&primary_release_date.lte=1979-12-31']
  ];
  var week=Math.floor(Date.now()/604800000)%rules.length;
  rules.slice(week).concat(rules.slice(0,week)).slice(0,3).forEach(function(rule){
    var rail=piRail(pixaDynamicPanel,rule[0]);
    piButton(rail.parentNode.querySelector('h2'),'See All',function(){
      pixaOpenHub({name:rule[0],rule:rule},false);
      pixaHub.status.textContent='Catalogue from TMDB';
    });
    piFill(rail,rule[1],'discover/'+rule[1]+'?sort_by=popularity.desc&'+rule[2],false,true);
  });
});
piButton(piLibraryHeader,'Release Calendar',pixaCalendar);
var pixaCalendarPanel=node('section','',piLibraryPanel);pixaCalendarPanel.id='pixaCalendar';pixaCalendarPanel.hidden=true;
piLibraryPanel.insertBefore(pixaCalendarPanel,piContinueLibrary);

var pixaOldDecorateDetail=piDecorateDetail;
piDecorateDetail=function(m,meta,preview){
  pixaOldDecorateDetail(m,meta,preview);
  var root=preview||el('detail');
  if(!root||root.querySelector('.pixaRecommendationControls'))return;
  var panel=node('div','',root);panel.className='pixaRecommendationControls';
  node('h3','Recommendations',panel);
  var id=m.id||m._id, tmdbId=meta.tmdbId||m.tmdbId;
  var candidate=tmdbId?'tmdb:'+piKind(m)+':'+tmdbId:id;
  function toggle(key,yes,no){
    var button=piButton(panel,pixaSetting(key,false)?no:yes,function(){
      var current=pixaSetting(key,false);pixaSet(key,current?false:(meta.name||m.name||true));
      button.textContent=current?yes:no;
    });
  }
  toggle('dismissed:'+candidate,'Not Interested','Undo Not Interested');
  toggle('seed:'+id,'Don’t Use for Recommendations','Use for Recommendations');
  if(m.piExplanation)node('p',m.piExplanation,panel);
};

var pixaLegacyLibrary=el('libraryresults'),pixaBrowseMode=false;
var pixaBrowseButton=piButton(piLibraryHeader,'Browse saved titles',function(){
  pixaBrowseMode=!pixaBrowseMode;pixaLibraryView();piRequestGrid();
});
function pixaLibraryView(){
  var search=piLibraryPanel.querySelector('input[type="search"], input[id*="Search"]');
  var filtered=!!(piLibraryFilter.value||(search&&search.value));
  pixaLegacyLibrary.classList.toggle('pixaLibraryDashboardHidden',!pixaBrowseMode&&!filtered);
  pixaBrowseButton.hidden=piLikedActive;
  pixaBrowseButton.textContent=pixaBrowseMode?'Back to Library dashboard':'Browse saved titles';
}
var pixaPreviousFilter=filterLibrary;
filterLibrary=function(){pixaPreviousFilter();pixaLibraryView();};
var pixaPreviousMode=piLibraryMode;
piLibraryMode=function(liked){pixaPreviousMode(liked);pixaLibraryView();};
pixaLibraryView();

if(typeof pixaLegacyPlayback==='undefined'){
  var pixaAudioSettings=piSettingsCard('Audio');
  pixaCheck(pixaAudioSettings,'Prefer English Audio',litePreferEnglishAudio(),function(on){
    putPref('pixaDisableEnglishAudio',!on);
  });
}
