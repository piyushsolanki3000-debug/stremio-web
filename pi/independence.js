// Use the existing library/progress UI with a separate local account namespace.
var piProfile='pi-local-v1', piSequence=0, piPending=Object.create(null);
var piAddons=[], piLegacyAPI=api, piRequest=request, piLegacyFind=tmdbFind;
window.__piReply=function(id,value,error){
  var cb=piPending[id]; delete piPending[id];
  if(cb)cb(error?new Error(error):null,value);
};
function piData(action,value,done){
  var id=String(++piSequence);
  piPending[id]=done;
  try{window.webkit.messageHandlers.piData.postMessage({id:id,action:action,value:value||null});}
  catch(e){delete piPending[id];done(e);}
}
function piText(x,max){return typeof x==='string'?x.slice(0,max):'';}
function piPoster(x){return typeof x==='string'&&/^https:\/\/image\.tmdb\.org\/t\/p\/[\w./-]+$/.test(x)?x:'';}
function piIdentifier(x){return /^(tt\d+(?::\d+:\d+)?|tmdb:(movie|tv):\d+(?::\d+:\d+)?)$/.test(x||'');}
function piDate(x){var time=Date.parse(x||'');return isFinite(time)?new Date(time).toISOString():'';}
function piClean(raw){
  if(!raw||!piIdentifier(raw._id)||['movie','series'].indexOf(raw.type)<0)return null;
  var old=raw.state||{}, state={};
  ['duration','timeOffset','timeWatched','overallTimeWatched','timesWatched','flaggedWatched'].forEach(function(key){
    var value=Number(old[key]);state[key]=isFinite(value)&&value>=0?value:0;
  });
  state.lastWatched=piDate(old.lastWatched);
  state.video_id=piIdentifier(old.video_id)?old.video_id:null;
  state.watched=piText(old.watched,16384)||null;
  state.noNotif=!!old.noNotif;
  var item={_id:raw._id,type:raw.type,name:piText(raw.name,300)||raw._id,poster:piPoster(raw.poster),
    posterShape:'poster',removed:!!raw.removed,temp:!!raw.temp,_ctime:piDate(raw._ctime),
    _mtime:piDate(raw._mtime),state:state};
  if(typeof raw.piLiked==='boolean')item.piLiked=raw.piLiked;
  if(typeof raw.piWatched==='boolean')item.piWatched=raw.piWatched;
  if(Number(raw.piRating)>=1&&Number(raw.piRating)<=10)item.piRating=Number(raw.piRating);
  if(Array.isArray(raw.piGenres))item.piGenres=raw.piGenres.slice(0,20).map(function(x){return piText(x,60);});
  if(raw.piEpisodes&&typeof raw.piEpisodes==='object'){
    item.piEpisodes={};
    Object.keys(raw.piEpisodes).filter(piIdentifier).slice(0,1500).forEach(function(key){
      item.piEpisodes[key]=!!raw.piEpisodes[key];
    });
  }
  if(Array.isArray(raw.piHistory)){
    var events=Object.create(null);
    raw.piHistory.slice(-1000).forEach(function(event){
      if(event&&piIdentifier(event.video)&&piDate(event.at)){
        var eventKey=event.video+'|'+piDate(event.at)+'|'+piText(event.id,80);
        events[eventKey]={video:event.video,at:piDate(event.at),id:piText(event.id,80)};
      }
    });
    item.piHistory=Object.keys(events).map(function(key){return events[key];});
  }
  return item;
}
function piPut(rows,done){
  piData('libraryPut',rows.map(piClean).filter(Boolean),done);
}
api=function(path,body,done){
  if(path==='datastoreGet')return piData('libraryGet',null,done);
  if(path==='datastorePut'){
    var changes=Array.isArray(body.changes)?body.changes:[];
    // Keep a separate viewing event when the existing completion counter advances.
    return piData('libraryGet',null,function(err,current){
      if(err)return done(err);
      var prior=Object.create(null);
      current.forEach(function(item){prior[item._id]=item;});
      changes.forEach(function(item){
        var old=prior[item._id], state=item.state||{};
        if(old){
          ['piLiked','piWatched','piGenres','piRating','piHistory','piEpisodes'].forEach(function(key){
            if(typeof item[key]==='undefined')item[key]=old[key];
          });
        }
        if(state.timesWatched>Number(old&&old.state&&old.state.timesWatched||0)&&piDate(state.lastWatched)){
          item.piWatched=true;
          item.piHistory=(item.piHistory||[]).concat([{video:state.video_id||item._id,at:state.lastWatched}]);
        }
      });
      piPut(changes,done);
    });
  }
  done(new Error('This account operation is unavailable in Independent Mode.'));
};

function piHTTPS(value){
  try{
    var u=new URL(value);
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&u.hostname&&value.length<=4096?u:null;
  }catch(e){return null;}
}
function piValidAddon(url){
  var u=piHTTPS(url);
  return u&&/\/manifest\.json$/.test(u.pathname)&&!/(^|\.)(strem\.io|stremio\.com|trakt\.tv)$/.test(u.hostname);
}
function piApplyAddons(){
  addons=piAddons.filter(function(entry){return entry.enabled!==false;});
  renderAccountAddons(); refreshCatalogs(); discoverLoaded=false;
}
loadAccount=function(id,stay){
  piData('addonsGet',null,function(error,rows){
    if(id!==session)return;
    piAddons=error?[]:rows;
    piApplyAddons();
    show(stay?'settings':'homePanel');
    el('library').click();
    piData('libraryGet',null,function(readError,records){
      if(!readError&&id===session){libraryItems=records;buildHome();}
    });
    if(error)account(error.message);
  });
};

function piKind(m){return m.type==='series'?'tv':'movie';}
function piTMDBID(m){
  var match=/^tmdb:(movie|tv):(\d+)$/.exec(m.id||m._id||'');
  return match&&match[1]===piKind(m)?match[2]:null;
}
tmdbFind=function(m,done){
  var id=piTMDBID(m);
  if(id)return tmdb(piKind(m)+'/'+id,done);
  return piLegacyFind(m,done);
};
getMeta=function(m,done){
  var kind=piKind(m);
  tmdbFind(m,function(error,baseRecord){
    if(error||!baseRecord||!baseRecord.id)return done(error||new Error('TMDB metadata unavailable.'));
    tmdb(kind+'/'+baseRecord.id+'?append_to_response=external_ids,videos,credits',function(err,data){
      if(err||!data)return done(err||new Error('Title unavailable.'));
      var meta=tmMerge(m,data);
      meta.id=m.id;
      if(kind==='movie')return done(null,{meta:meta});
      var seasons=(data.seasons||[]).filter(function(s){return Number.isInteger(s.season_number)&&s.season_number>=0;});
      var videos=[], index=0;
      function next(){
        if(index===seasons.length){meta.videos=videos;return done(null,{meta:meta});}
        var season=seasons[index++].season_number;
        tmdb('tv/'+data.id+'/season/'+season,function(failure,record){
          if(failure)return done(new Error('Unable to retrieve season '+season+' from TMDB.'));
          (record.episodes||[]).forEach(function(ep){
            if(!Number.isInteger(ep.episode_number)||ep.episode_number<1)return;
            videos.push({id:m.id+':'+season+':'+ep.episode_number,season:season,episode:ep.episode_number,
              title:ep.name,overview:ep.overview,released:ep.air_date,thumbnail:tmdbImage(ep.still_path,'w342')});
          });
          next();
        });
      }
      next();
    });
  });
};
function piTitle(t,kind){
  return {id:'tmdb:'+kind+':'+t.id,type:kind==='tv'?'series':'movie',name:t.name||t.title,
    poster:tmdbImage(t.poster_path,'w342'),genre_ids:t.genre_ids||[],piDate:t.release_date||t.first_air_date};
}
var piSupports=supports;
supports=function(addon,resource,t,id){
  if((resource==='stream'||resource==='subtitles')&&/^tmdb:/.test(id||''))return false;
  return piSupports(addon,resource,t,id);
};
var piOriginalDetail=detail;
detail=function(m){
  if(!piTMDBID(m))return piOriginalDetail(m);
  tmdb(piKind(m)+'/'+piTMDBID(m)+'/external_ids',function(err,record){
    if(!err&&record&&/^tt\d+$/.test(record.imdb_id||''))m.id=record.imdb_id;
    piOriginalDetail(m);
  });
};
request=function(url,done){
  var u=piHTTPS(url);
  if(!u)return done(new Error('Invalid HTTPS address.'));
  if(/(^|\.)(strem\.io|stremio\.com|trakt\.tv)$/.test(u.hostname)){
    var meta=/^\/meta\/(movie|series)\/([^/]+)\.json$/.exec(u.pathname);
    if(meta)return getMeta({type:meta[1],id:decodeURIComponent(meta[2])},done);
    var catalog=/^\/catalog\/(movie|series)\/(top|imdbRating)(?:\/([^/]+))?\.json$/.exec(u.pathname);
    if(catalog){
      var kind=catalog[1]==='series'?'tv':'movie', query=new URLSearchParams(catalog[3]||'');
      var term=query.get('search');
      var page=Math.max(1,Math.floor((Number(query.get('skip'))||0)/20)+1);
      var path=term?'search/'+kind+'?query='+encodeURIComponent(term):kind+'/'+(catalog[2]==='imdbRating'?'top_rated':'popular')+'?language=en';
      return tmdb(path+'&page='+Math.min(500,page),function(err,data){
        done(err,err?null:{metas:(data.results||[]).map(function(t){return piTitle(t,kind);})});
      });
    }
    return done(new Error('Legacy provider disabled in Independent Mode.'));
  }
  return piRequest(url,done);
};

function piReload(){
  piData('libraryGet',null,function(error,rows){
    if(error)return;
    libraryItems=rows;
    renderContinue();
    if(!el('libPanel').hidden)el('library').click();
    if(!el('homePanel').hidden)buildHome();
  });
}
function piMerge(incoming,current){
  var merged=Object.create(null), count={imported:0,merged:0,skipped:0,unresolved:0};
  current.forEach(function(row){merged[row._id]=row;});
  incoming.forEach(function(raw){
    var row=piClean(raw);
    if(!row){count.unresolved++;return;}
    var existing=merged[row._id];
    if(!existing){merged[row._id]=row;count.imported++;return;}
    var newer=String(row._mtime||'')>String(existing._mtime||'')?row:existing;
    var other=newer===row?existing:row;
    var combined=Object.assign({},other,newer);
    combined.piHistory=(existing.piHistory||[]).concat(row.piHistory||[]);
    combined.piEpisodes=Object.assign({},other.piEpisodes||{},newer.piEpisodes||{});
    if(JSON.stringify(piClean(combined))===JSON.stringify(piClean(existing)))count.skipped++;
    else count.merged++;
    merged[row._id]=piClean(combined);
  });
  return {records:Object.keys(merged).map(function(key){return merged[key];}),counts:count};
}
function piTraktRows(source){
  return source.map(function(event){
    var media=event&&(event.movie||event.show), id=media&&media.ids&&media.ids.imdb;
    if(!/^tt\d+$/.test(id||''))return null;
    var stamp=piDate(event.watched_at||event.last_watched_at);
    var added=piDate(event.listed_at||event.collected_at);
    var ep=event.episode;
    var video=ep&&Number.isInteger(ep.season)&&ep.season>=0&&Number.isInteger(ep.number)&&ep.number>0?
      id+':'+ep.season+':'+ep.number:id;
    return {_id:id,name:media.title,type:event.show?'series':'movie',_mtime:stamp||added,
      _ctime:added,removed:!added,temp:!added,piRating:event.rating,
      piWatched:stamp&&!ep?true:undefined,state:{lastWatched:stamp},
      piEpisodes:stamp&&ep&&video!==id?{[video]:true}:undefined,
      piHistory:stamp?[{video:video,at:stamp,id:event.id==null?'':String(event.id)}]:[]};
  });
}
function piPreferences(){
  var preferences={};
  ['preferredProvider','posterMode','homeLayout','hideCompleted','shelfOrder','hiddenShelves'].forEach(function(key){
    var value=pref(key,null);
    if(value!==null)preferences[key]=value;
  });
  return preferences;
}
function piPreview(incoming,replace,status,preferences){
  if(!Array.isArray(incoming)||incoming.length>12000){status.textContent='Unsupported or oversized data.';return;}
  piData('libraryGet',null,function(error,rows){
    if(error){status.textContent=error.message;return;}
    var result=piMerge(incoming,replace?[]:rows), counts=result.counts;
    var summary=counts.imported+' imported, '+counts.merged+' merged, '+counts.skipped+' unchanged, '+counts.unresolved+' unresolved.';
    if(replace&&counts.unresolved){status.textContent=summary+' Restore requires all records to validate.';return;}
    if(!confirm(summary+' '+(replace?'Replace local library and viewing records?':'Merge into local data?')))return;
    piData(replace?'libraryRestore':'libraryPut',result.records,function(err){
      status.textContent=err?err.message:summary;
      if(!err){
        if(preferences&&typeof preferences==='object'){
          Object.keys(piPreferences()).concat(['preferredProvider','posterMode','homeLayout','hideCompleted','shelfOrder','hiddenShelves'])
            .forEach(function(key){if(Object.prototype.hasOwnProperty.call(preferences,key))putPref(key,preferences[key]);});
        }
        piReload();
      }
    });
  });
}
function piSettingsCard(title){
  var card=node('div','',settingsRoot);
  card.className='settingsCard';card.hidden=true;
  node('h3',title,card);
  var index=settingsCards.length;
  settingsCards.push(card);
  var access=node('button','',settingsMenu);
  node('span',title,access);node('span','›',access);
  access.onclick=function(){settingsPage(index);if(card.piRender)card.piRender();};
  return card;
}
function piButton(parent,title,action){
  var button=node('button',title,parent);
  button.type='button';button.onclick=action;
  return button;
}
Array.prototype.forEach.call(settingsMenu.querySelectorAll('button'),function(button){
  if(/^(Account|Trakt sync)/.test(button.textContent))button.hidden=true;
});
var piSettings=piSettingsCard('Independent Data');
var piDataStatus=node('p','Independent Mode · local profile',piSettings);
var piCounts=node('p','',piSettings);
piSettings.piRender=function(){
  piData('libraryGet',null,function(error,rows){
    if(error){piCounts.textContent=error.message;return;}
    piCounts.textContent=rows.filter(function(x){return !x.removed&&!x.temp;}).length+' library · '+
      rows.filter(piIsWatched).length+' watched · '+rows.filter(function(x){return x.piLiked;}).length+' liked';
  });
};
var piFile=node('input','',piSettings);
piFile.type='file';piFile.accept='.json,application/json';piFile.hidden=true;
var piReplace=false;
piFile.onchange=function(){
  var file=piFile.files[0];
  if(!file)return;
  if(file.size>24*1024*1024){piDataStatus.textContent='File exceeds 24 MB.';return;}
  var reader=new FileReader();
  reader.onload=function(){
    try{
      var parsed=JSON.parse(reader.result);
      if(parsed&&parsed.schema===1&&Array.isArray(parsed.library))piPreview(parsed.library,piReplace,piDataStatus,parsed.preferences);
      else if(!piReplace&&Array.isArray(parsed)){
        var rows=parsed.length&&parsed[0]&&parsed[0]._id?parsed:piTraktRows(parsed);
        piPreview(rows,false,piDataStatus);
      }else piDataStatus.textContent='Unsupported backup format.';
    }catch(error){piDataStatus.textContent='Invalid JSON.';}
  };
  reader.onerror=function(){piDataStatus.textContent='Could not open the selected file.';};
  reader.readAsText(file);
};
piButton(piSettings,'Export Personal Data',function(){
  piData('libraryGet',null,function(error,rows){
    if(error){piDataStatus.textContent=error.message;return;}
    var backup={schema:1,profile:piProfile,exportedAt:new Date().toISOString(),library:rows.map(piClean).filter(Boolean),
      preferences:piPreferences(),addons:piAddons.map(function(entry){return {name:entry.name,enabled:entry.enabled!==false};})};
    nativeSend('piExport',{json:JSON.stringify(backup)});
  });
});
piButton(piSettings,'Import Personal Data',function(){piReplace=false;piFile.value='';piFile.click();});
piButton(piSettings,'Restore Backup',function(){piReplace=true;piFile.value='';piFile.click();});
piButton(piSettings,'Read Stremio Library',function(){
  var key=prompt('Enter a Stremio account auth key for this one-time read.');
  if(!key)return;
  piLegacyAPI('datastoreGet',{authKey:key,collection:'libraryItem',ids:[],all:true},function(error,rows){
    if(error||!Array.isArray(rows)){piDataStatus.textContent='Stremio library could not be read.';return;}
    piPreview(rows,false,piDataStatus);
  });
});
piButton(piSettings,'Read Stremio Add-ons',function(){
  var key=prompt('Enter a Stremio account auth key for this one-time read.');
  if(!key)return;
  piLegacyAPI('addonCollectionGet',{type:'AddonCollectionGet',authKey:key,update:false},function(error,result){
    var list=Array.isArray(result)?result:result&&result.addons;
    if(error||!Array.isArray(list)){piDataStatus.textContent='Stremio add-ons could not be read.';return;}
    var valid=list.filter(function(a){return a&&piValidAddon(a.transportUrl)&&a.manifest&&a.manifest.id;});
    var fresh=valid.filter(function(a){return !piAddons.some(function(b){return b.url===a.transportUrl;});});
    if(!confirm('Import '+fresh.length+' add-ons? '+(list.length-fresh.length)+' already present or unsupported.'))return;
    piSaveAddons(piAddons.concat(fresh.map(function(a){return {url:a.transportUrl,name:piText(a.manifest.name,120)||'Add-on',
      manifest:a.manifest,enabled:true};})),piDataStatus);
  });
});

var piAddonCard=piSettingsCard('Add-ons Manager');
var piAddonStatus=node('p','',piAddonCard), piAddonRows=node('div','',piAddonCard);
function piSaveAddons(rows,status){
  piData('addonsPut',rows,function(error){
    status.textContent=error?error.message:'Add-ons saved on this device.';
    if(error)return;
    piAddons=rows;piApplyAddons();piAddonCard.piRender();
  });
}
function piFetchManifest(url,done){
  if(!piValidAddon(url))return done(new Error('Enter a supported HTTPS manifest.json URL.'));
  request(url,function(error,result){
    if(error||!result||typeof result.id!=='string'||!Array.isArray(result.resources)||
       typeof result.name!=='string')return done(new Error('Could not read a compatible add-on manifest.'));
    done(null,{url:url,name:piText(result.name,120),manifest:result,enabled:true});
  });
}
function piConfigureAddon(index){
  var url=prompt('Enter the private HTTPS manifest URL.');
  if(!url)return;
  piFetchManifest(url.trim(),function(error,entry){
    if(error){piAddonStatus.textContent=error.message;return;}
    if(piAddons.some(function(row,i){return row.url===entry.url&&index!==i;})){
      piAddonStatus.textContent='This configuration is already installed.';return;
    }
    var rows=piAddons.slice();
    if(index<0)rows.push(entry);else{entry.enabled=rows[index].enabled;rows[index]=entry;}
    piSaveAddons(rows,piAddonStatus);
  });
}
piButton(piAddonCard,'Add HTTPS Manifest',function(){piConfigureAddon(-1);});
piAddonCard.piRender=function(){
  piAddonRows.textContent='';
  piAddons.forEach(function(entry,index){
    var row=node('div','',piAddonRows);
    node('strong',entry.name,row);
    node('p',piText(entry.manifest.description,320),row);
    piButton(row,entry.enabled===false?'Enable':'Disable',function(){
      var rows=piAddons.slice();rows[index]=Object.assign({},entry,{enabled:entry.enabled===false});
      piSaveAddons(rows,piAddonStatus);
    });
    if(index>0)piButton(row,'Raise Priority',function(){
      var rows=piAddons.slice();rows[index]=rows[index-1];rows[index-1]=entry;piSaveAddons(rows,piAddonStatus);
    });
    piButton(row,'Replace Configuration',function(){piConfigureAddon(index);});
    piButton(row,'Test Connection',function(){
      piFetchManifest(entry.url,function(error){piAddonStatus.textContent=error?error.message:entry.name+' is reachable.';});
    });
    piButton(row,'Remove',function(){
      if(confirm('Remove '+entry.name+'?'))piSaveAddons(piAddons.filter(function(_,i){return i!==index;}),piAddonStatus);
    });
  });
};
function piIsWatched(row){
  return typeof row.piWatched==='boolean'?row.piWatched:!!(row.state&&row.state.timesWatched);
}
function piNewItem(m,meta){
  return {_id:m.id,type:m.type,name:meta.name||m.name,poster:meta.poster||m.poster,
    removed:true,temp:true,_ctime:new Date().toISOString(),state:{}};
}
function piDecorateDetail(m,meta,preview){
  var actions=preview.querySelector('.heroActions');
  if(!actions||actions.querySelector('.piWatched'))return;
  var item=libraryItems.find(function(row){return row._id===m.id;})||piNewItem(m,meta);
  function toggle(key,chosen,button){
    button.disabled=true;
    api('datastoreGet',{},function(error,rows){
      if(error){button.disabled=false;alert(error.message);return;}
      var latest=rows.find(function(row){return row._id===m.id;})||piNewItem(m,meta);
      latest[key]=chosen;latest.piGenres=meta.genres||[];latest._mtime=new Date().toISOString();
      piPut([latest],function(failure){
        button.disabled=false;
        if(failure){alert(failure.message);return;}
        item=latest;paint();piReload();
      });
    });
  }
  var watched=piButton(actions,'✓',function(){
    if(m.type==='series'){
      alert('Mark individual episodes from the Episodes section.');return;
    }
    toggle('piWatched',!piIsWatched(item),watched);
  });
  var liked=piButton(actions,'♡',function(){toggle('piLiked',!item.piLiked,liked);});
  watched.className='piWatched';liked.className='piLiked';
  function paint(){
    watched.setAttribute('aria-label',piIsWatched(item)?'Mark unwatched':'Mark watched');
    watched.setAttribute('aria-pressed',String(piIsWatched(item)));
    liked.textContent=item.piLiked?'♥':'♡';
    liked.setAttribute('aria-label',item.piLiked?'Unlike':'Like');
    liked.setAttribute('aria-pressed',String(!!item.piLiked));
  }
  paint();
}
var piRenderMeta=renderMeta;
renderMeta=function(m,meta,parent){
  var result=piRenderMeta(m,meta,parent);
  piDecorateDetail(m,meta,parent);
  return result;
};

function piRecently(kind){
  var today=new Date(), start=new Date(today.getTime()-30*86400000);
  var field=kind==='movie'?'release_date':'air_date';
  return 'discover/'+kind+'?sort_by=popularity.desc&'+field+'.gte='+start.toISOString().slice(0,10)+
    '&'+field+'.lte='+today.toISOString().slice(0,10)+(kind==='movie'?'&region=IN&with_release_type=2%7C3%7C4':'&include_null_first_air_dates=false');
}
var piCategories=tmdbCategoryOptions;
tmdbCategoryOptions=function(){return piCategories().concat([['Recently Released',piRecently(type==='series'?'tv':'movie')]]);};
function piRank(titles,signals){
  var total=0, weights=[40,30,20,10], counts=Object.create(null);
  signals.forEach(function(signal){
    var traits=[signal.piLiked,piIsWatched(signal),Number(signal.state&&signal.state.timeOffset)>0,!signal.removed&&!signal.temp];
    var weight=traits.reduce(function(sum,on,index){return sum+(on?weights[index]:0);},0);
    if(!weight||!signal.piGenres||!signal.piGenres.length)return;
    total+=weight;
    signal.piGenres.forEach(function(genre){counts[genre]=(counts[genre]||0)+weight/signal.piGenres.length;});
  });
  return titles.map(function(title,index){
    var score=(title.genres||[]).reduce(function(sum,g){return sum+(counts[g]||0);},0)/(total||1);
    return {title:title,score:score,index:index};
  }).sort(function(a,b){return b.score-a.score||a.index-b.index;}).map(function(entry){return entry.title;});
}
function piRail(root,title){
  var shelf=node('div','',root);shelf.className='homeShelf';
  node('h2',title,shelf);
  var rail=node('div','',shelf);rail.className='shelfRow';
  return rail;
}
function piCard(rail,m){
  var card=node('button','',rail);card.className='homeExtraTile';
  if(m.poster){var image=node('img','',card);image.alt='';deferArtwork(image,m.poster);}
  node('strong',m.name,card);card.onclick=function(){detail(Object.assign({},m));};
}
function piFill(rail,kind,path,recommend){
  tmdb(path,function(error,data){
    if(!rail.isConnected||liteNativeIsolating())return;
    if(error){node('p',tmdbKey()?'Catalogue unavailable.':'Set your TMDB API key in Settings.',rail);return;}
    var genreList=tmdbGenreLists[kind==='tv'?'series':'movie']||[];
    var titles=(data.results||[]).map(function(row){
      var title=piTitle(row,kind);
      title.genres=(row.genre_ids||[]).map(function(id){
        var genre=Array.isArray(genreList)&&genreList.find(function(g){return g.id===id;});return genre&&genre.name;
      }).filter(Boolean);
      return title;
    });
    if(recommend)titles=piRank(titles,libraryItems.filter(function(row){return row.type===(kind==='tv'?'series':'movie');}));
    titles.slice(0,20).forEach(function(title){piCard(rail,title);});
  });
}
buildHome=function(){
  if(liteNativeIsolating()){liteHomeBuildPending=true;return;}
  liteHomeBuildPending=false;
  var root=el('homeCatalogs');root.textContent='';
  el('featuredHome').hidden=true;
  el('homeWatchHistory').hidden=true;
  el('watchlistHome').hidden=true;
  [['Popular Movies','movie','movie/popular'],['Top Rated Movies','movie','movie/top_rated'],
   ['Popular TV Shows','tv','tv/popular'],['Top Rated TV Shows','tv','tv/top_rated'],
   ['Recently Released Movies','movie',piRecently('movie')],['Recently Aired TV Shows','tv',piRecently('tv')]]
    .forEach(function(config){piFill(piRail(root,config[0]),config[1],config[2],false);});
  ['movie','series'].forEach(function(type){
    var rail=piRail(root,type==='movie'?'Recently Watched Movies':'Recently Watched TV Shows');
    libraryItems.filter(function(row){return row.type===type&&row.state&&row.state.lastWatched;})
      .sort(function(a,b){return b.state.lastWatched.localeCompare(a.state.lastWatched);})
      .slice(0,20).forEach(function(row){piCard(rail,Object.assign({},row,{id:row._id}));});
  });
  piFill(piRail(root,'Recommended for You Movies'),'movie','movie/popular',true);
  piFill(piRail(root,'Recommended for You TV Shows'),'tv','tv/popular',true);
  if(tmdbKey())indiaStreamingServices.forEach(function(service){
    piFill(piRail(root,service[1]),'movie','discover/movie?watch_region=IN&with_watch_providers='+service[0]+
      '&with_watch_monetization_types=flatrate&sort_by=popularity.desc',false);
  });
};
var piLibraryFilter=node('select','',el('libPanel').querySelector('.libraryTop')||el('libPanel'));
piLibraryFilter.setAttribute('aria-label','Library filter');
[['','All titles'],['watched','Watched'],['unwatched','Unwatched'],['liked','Liked'],
 ['added','Recently added'],['viewed','Recently watched']].forEach(function(choice){
  node('option',choice[1],piLibraryFilter).value=choice[0];
});
var piOriginalFilter=filterLibrary;
filterLibrary=function(){
  piOriginalFilter();
  var value=piLibraryFilter.value;
  if(!value)return;
  var root=el('libraryresults'), byId=Object.create(null);
  libraryItems.forEach(function(record){byId[record._id]=record;});
  var tiles=Array.prototype.slice.call(root.querySelectorAll('[data-pi-id]'));
  if(value==='added'||value==='viewed'){
    var date=function(tile){
      var row=byId[tile.getAttribute('data-pi-id')];
      return row?(value==='added'?row._ctime:row.state&&row.state.lastWatched)||'':'';
    };
    tiles.sort(function(a,b){return date(b).localeCompare(date(a));});
    tiles.forEach(function(tile){if(!date(tile))tile.hidden=true;root.appendChild(tile);});
    return;
  }
  tiles.forEach(function(tile){
    var row=byId[tile.getAttribute('data-pi-id')];
    if(!row||!(value==='liked'?row.piLiked:value==='watched'?piIsWatched(row):!piIsWatched(row)))tile.hidden=true;
  });
};
piLibraryFilter.onchange=filterLibrary;

var piLoad=load;
load=function(search,more){
  if(!String(search||'').trim())return piLoad(search,more);
  var kind=type==='series'?'tv':'movie';
  el('results').textContent='';
  el('moreCatalog').hidden=true;
  browseTmdbRows('search/'+kind+'?query='+encodeURIComponent(String(search).trim())+'&include_adult=false',kind,el('serviceResults'));
};

var piDiscoverPanel=node('div','',el('discoverHighlights'));
piDiscoverPanel.className='homeShelf';
node('h2','Curated Collections',piDiscoverPanel);
var piCollectionResults=node('div','',piDiscoverPanel);
function piCollection(name,kind,path,recommend){
  var button=piButton(piDiscoverPanel,name,function(){
    var rail=piRail(piCollectionResults,name);
    Array.prototype.slice.call(piCollectionResults.children).forEach(function(other){
      if(other!==rail.parentNode)other.remove();
    });
    piFill(rail,kind,path,recommend);
  });
  piDiscoverPanel.insertBefore(button,piCollectionResults);
}
piCollection('Classic Comedies','movie','discover/movie?with_genres=35&primary_release_date.lte=2000-12-31&sort_by=vote_average.desc&vote_count.gte=200',false);
piCollection('Crime Thrillers','movie','discover/movie?with_genres=80,53&sort_by=popularity.desc',false);
piCollection('Family Entertainment','movie','discover/movie?with_genres=10751&sort_by=popularity.desc',false);
piCollection('Sitcoms You May Like','tv','discover/tv?with_genres=35&sort_by=popularity.desc',true);
piCollection('Recently Aired Talk Shows','tv',piRecently('tv')+'&with_genres=10767',false);
