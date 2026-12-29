// Use the existing library/progress UI with a separate local account namespace.
var piProfile='pi-local-v1', piSequence=0, piPending=Object.create(null);
var piAddons=[], piRequest=request, piLegacyFind=tmdbFind;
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
// Retain a dated clear decision so an older cloud row cannot restore it.
function piHistoryClearTime(row,video){
  var cleared=row&&row.piHistoryCleared||{};
  var at=cleared[video]||'';
  if(row&&row.type==='series'&&row.piTMDB){
    var end=String(video||'').match(/:\d+:\d+$/);
    if(end){
      [row._id,'tmdb:tv:'+row.piTMDB].forEach(function(id){
        var alias=cleared[id+end[0]]||'';
        if(alias>at)at=alias;
      });
    }
  }
  return at;
}
function piApplyHistoryClears(row){
  if(!row.piHistoryCleared)return row;
  row.piHistory=(row.piHistory||[]).filter(function(event){
    return event.at>piHistoryClearTime(row,event.video);
  });
  Object.keys(row.piHistoryCleared).forEach(function(video){
    var cutoff=piHistoryClearTime(row,video);
    var watchedLater=row.piHistory.some(function(event){return event.video===video&&event.at>cutoff;});
    if(row.type==='movie'){
      if(video===row._id&&!watchedLater&&(row.piWatchedAt||'')<=cutoff)row.piWatched=false;
    }else if(!watchedLater&&((row.piEpisodeMarkedAt||{})[video]||'')<=cutoff){
      if(!row.piEpisodes)row.piEpisodes={};
      row.piEpisodes[video]=false;
    }
  });
  var state=row.state||{}, video=state.video_id||row._id, cutoff=piHistoryClearTime(row,video);
  if(cutoff&&state.timeOffset&&(row.piProgressAt||'')<=cutoff){
    state.timeOffset=0;state.duration=0;state.timeWatched=0;
  }
  return row;
}
function piMergeHistoryDates(a,b){
  var result=Object.assign({},a);
  Object.keys(b||{}).forEach(function(video){
    if(!result[video]||b[video]>result[video])result[video]=b[video];
  });
  return result;
}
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
  if(/^[a-z]{2}$/.test(raw.piOriginalLanguage||''))item.piOriginalLanguage=raw.piOriginalLanguage;
  item.piLikedAt=piDate(raw.piLikedAt);
  item.piWatchedAt=piDate(raw.piWatchedAt);
  item.piTMDB=Number.isInteger(raw.piTMDB)&&raw.piTMDB>0?raw.piTMDB:null;
  item.piPreference=piPreference(raw);
  item.piLiked=item.piPreference==='liked';
  item.piPreferenceAt=piDate(raw.piPreferenceAt)||item.piLikedAt||item._mtime;
  item.piMembershipAt=piDate(raw.piMembershipAt)||item._mtime;
  item.piProgressAt=piDate(raw.piProgressAt)||item._mtime;
  if(typeof raw.piWatched==='boolean')item.piWatched=raw.piWatched;
  if(Number(raw.piRating)>=1&&Number(raw.piRating)<=10)item.piRating=Number(raw.piRating);
  if(Array.isArray(raw.piGenres))item.piGenres=raw.piGenres.slice(0,20).map(function(x){return piText(x,60);});
  if(raw.piEpisodes&&typeof raw.piEpisodes==='object'){
    item.piEpisodes={};
    Object.keys(raw.piEpisodes).filter(piIdentifier).forEach(function(key){
      item.piEpisodes[key]=!!raw.piEpisodes[key];
    });
  }
  if(Array.isArray(raw.piHistory)){
    var events=Object.create(null);
    raw.piHistory.forEach(function(event){
      if(event&&piIdentifier(event.video)&&piDate(event.at)){
        var eventKey=event.video+'|'+piDate(event.at)+'|'+piText(event.id,80);
        events[eventKey]={video:event.video,at:piDate(event.at),id:piText(event.id,80)};
      }
    });
    item.piHistory=Object.keys(events).map(function(key){return events[key];});
  }
  ['piHistoryCleared','piEpisodeMarkedAt'].forEach(function(field){
    if(!raw[field]||typeof raw[field]!=='object')return;
    var dates={};
    Object.keys(raw[field]).filter(piIdentifier).forEach(function(video){
      var at=piDate(raw[field][video]);if(at)dates[video]=at;
    });
    if(Object.keys(dates).length)item[field]=dates;
  });
  return piApplyHistoryClears(item);
}
function piPut(rows,done){
  piData('libraryPut',rows.map(piClean).filter(Boolean),function(error,result){
    if(!error&&typeof piCloudSchedule==='function')piCloudSchedule();
    done(error,result);
  });
}
api=function(path,body,done){
  if(path==='datastoreGet'){
    var id=body&&body.onlyTitle;
    return piIdentifier(id)?piData('libraryGetOne',id,done):piData('libraryGet',null,done);
  }
  if(path==='datastorePut'){
    var changes=Array.isArray(body.changes)?body.changes:[];
    // Keep a separate viewing event when the existing completion counter advances.
    var single=typeof pixaLegacyPlayback==='undefined'&&changes.length===1&&piIdentifier(changes[0]&&changes[0]._id);
    return piData(single?'libraryGetOne':'libraryGet',single?changes[0]._id:null,function(err,current){
      if(err)return done(err);
      var prior=Object.create(null);
      current.forEach(function(item){prior[item._id]=item;});
      changes.forEach(function(item){
        var old=prior[item._id], state=item.state||{};
        if(old){
          ['piMembershipAt','piProgressAt','piPreference','piPreferenceAt','piLiked','piWatched','piGenres','piRating','piHistoryCleared','piEpisodeMarkedAt','piHistory','piEpisodes','piLikedAt','piWatchedAt','piTMDB'].forEach(function(key){
            if(typeof item[key]==='undefined')item[key]=old[key];
          });
        }
        if(old){
          if(old.removed!==item.removed||old.temp!==item.temp)item.piMembershipAt=piDate(item._mtime);
          var previous=old.state||{};
          if(previous.video_id!==state.video_id||previous.timeOffset!==state.timeOffset||previous.duration!==state.duration)
            item.piProgressAt=piDate(item._mtime);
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
loadAccount=function(id,stay,background){
  piData('addonsGet',null,function(error,rows){
    if(id!==session)return;
    piAddons=error?[]:rows;
    piApplyAddons();
    if(background){if(error)account(error.message);return;}
    show(stay?'settings':'homePanel');
    el('library').click();
    piData('libraryGet',null,function(readError,records){
      if(!readError&&id===session){libraryItems=records;renderContinue();buildHome();piRenderLibraryExtras();piDiscoverRecommendations();}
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
      meta.piOriginalLanguage=data.original_language;
      pixaRememberLanguage(m.id,data.original_language);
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
    poster:tmdbImage(t.poster_path,'w342'),genre_ids:t.genre_ids||[],piOriginalLanguage:t.original_language,piOrigins:t.origin_country||[],piDate:t.release_date||t.first_air_date};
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
    piRenderLibraryExtras();
    if(!el('libPanel').hidden)el('library').click();
    piRefreshPersonal();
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
    if(raw.piImportFields){
      if(!raw.piImportFields.membership){combined.removed=existing.removed;combined.temp=existing.temp;}
      if(!raw.piImportFields.progress){
        combined.state=Object.assign({},combined.state,{
          timeOffset:existing.state.timeOffset,duration:existing.state.duration,video_id:existing.state.video_id
        });
      }
    }
    combined.piHistory=(existing.piHistory||[]).concat(row.piHistory||[]);
    combined.piEpisodes=Object.assign({},other.piEpisodes||{},newer.piEpisodes||{});
    combined.piHistoryCleared=piMergeHistoryDates(existing.piHistoryCleared,row.piHistoryCleared);
    combined.piEpisodeMarkedAt=piMergeHistoryDates(existing.piEpisodeMarkedAt,row.piEpisodeMarkedAt);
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
    var paused=piDate(event.paused_at), runtime=Number((event.episode||media).runtime), percent=Number(event.progress);
    var ep=event.episode;
    var video=ep&&Number.isInteger(ep.season)&&ep.season>=0&&Number.isInteger(ep.number)&&ep.number>0?
      id+':'+ep.season+':'+ep.number:id;
    return {piImportFields:{membership:!!added,progress:!!paused},_id:id,name:media.title,type:event.show?'series':'movie',_mtime:stamp||added||paused||piDate(event.rated_at),
      _ctime:added,removed:!added,temp:!added,piRating:event.rating,
      piWatched:stamp&&!ep?true:undefined,state:{lastWatched:stamp,
        video_id:paused&&runtime>0&&percent>0&&percent<100?video:null,
        duration:paused&&runtime>0?runtime*60000:0,
        timeOffset:paused&&runtime>0&&percent>0&&percent<100?Math.round(runtime*600*percent):0},
      piEpisodes:stamp&&ep&&video!==id?{[video]:true}:undefined,
      piHistory:stamp?[{video:video,at:stamp,id:event.id==null?'':String(event.id)}]:[]};
  });
}
function piPreferences(){
  var preferences={};
  ['preferredProvider','posterMode','homeLayout','hideCompleted','shelfOrder','hiddenShelves','piLanguages','piGenres','piDismissed','pixaDisableEnglishAudio'].forEach(function(key){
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
          Object.keys(piPreferences()).concat(['preferredProvider','posterMode','homeLayout','hideCompleted','shelfOrder','hiddenShelves','piLanguages','piGenres','piDismissed','pixaDisableEnglishAudio'])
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
  if(/^(Account|Trakt sync|Add-ons)(?:\s|›|$)/.test(button.textContent))button.hidden=true;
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
function piSecretEntry(parent,title,placeholder,submit){
  var form=node('form','',parent), label=node('label',placeholder,form);
  var input=node('input','',label);
  input.type='password';input.autocomplete='off';input.required=true;
  form.hidden=true;
  var button=node('button',title,form);button.type='submit';
  piButton(form,'Cancel',function(){input.value='';form.hidden=true;});
  form.onsubmit=function(event){
    event.preventDefault();
    var value=input.value.trim();input.value='';form.hidden=true;
    if(value)submit(value);
  };
  return function(){form.hidden=false;input.focus();};
}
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
function piConfigureAddon(index,url){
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
var piAddonIndex=-1;
var piOpenAddonForm=piSecretEntry(piAddonCard,'Validate and Save','Private HTTPS manifest URL',function(url){
  piConfigureAddon(piAddonIndex,url);
});
piButton(piAddonCard,'Add HTTPS Manifest',function(){piAddonIndex=-1;piOpenAddonForm();});
piAddonCard.piRender=function(){
  piAddonRows.textContent='';
  piAddons.forEach(function(entry,index){
    var row=node('div','',piAddonRows);
    node('strong',entry.name,row);
    row.className='piAddonRow';
    node('small',entry.enabled===false?'Saved · Disabled':'Saved · Enabled',row);
    if(entry.manifest.description){
      var info=node('details','',row);
      node('summary','Provider description',info);
      node('p',piText(entry.manifest.description,320),info);
    }
    piButton(row,entry.enabled===false?'Enable':'Disable',function(){
      var rows=piAddons.slice();rows[index]=Object.assign({},entry,{enabled:entry.enabled===false});
      piSaveAddons(rows,piAddonStatus);
    });
    if(index>0)piButton(row,'Raise Priority',function(){
      var rows=piAddons.slice();rows[index]=rows[index-1];rows[index-1]=entry;piSaveAddons(rows,piAddonStatus);
    });
    piButton(row,'Replace Configuration',function(){piAddonIndex=index;piOpenAddonForm();});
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
function piUpdateTitle(m,meta,edit,done){
  api('datastoreGet',{},function(error,rows){
    if(error)return done(error);
    var item=rows.find(function(row){return row._id===m.id;})||piNewItem(m,meta);
    var now=new Date().toISOString();
    edit(item,now);
    if(meta.genres&&meta.genres.length)item.piGenres=meta.genres;
    if(meta.tmdbId)item.piTMDB=meta.tmdbId;
    if(meta.piOriginalLanguage)item.piOriginalLanguage=meta.piOriginalLanguage;
    item._mtime=now;
    piPut([item],function(err){
      if(err)return done(err);
      libraryItems=rows.filter(function(row){return row._id!==item._id;}).concat([item]);
      done(null,item);piReload();
    });
  });
}
// Contextual marks change the same lifetime state as the title-page tick.
watchState=function(id,ids){
  var row=libraryItems.find(function(item){return item._id===id;});
  var legacy={};
  try{legacy=decodeWatch(row&&row.state&&row.state.watched,ids);}catch(error){}
  if(typeof pixaProgress!=='undefined')return pixaProgress.watchedMap(row,ids,legacy);
  if(!row)return legacy;
  (row.piHistory||[]).forEach(function(event){if(ids.indexOf(event.video)>=0)legacy[event.video]=true;});
  ids.forEach(function(video){
    if((row.piEpisodes||{})[video]===true)legacy[video]=true;
    if((row.piEpisodes||{})[video]===false)delete legacy[video];
  });
  return legacy;
};
cloudWatch=function(media,ids,targets,watched,done){
  var known=new Set(ids);
  var movie=media.type==='movie';
  if(!movie&&(!targets.length||targets.some(function(video){return !known.has(video)||!piIdentifier(video);}))){
    if(done)done(false);
    return;
  }
  piUpdateTitle(media,{},function(row,now){
    if(movie){
      row.piWatched=watched;row.piWatchedAt=now;
    }else{
      row.piEpisodes=Object.assign({},row.piEpisodes);
      targets.forEach(function(video){
        row.piEpisodes[video]=watched;
        if(watched&&piHistoryClearTime(row,video)){
          if(!row.piEpisodeMarkedAt)row.piEpisodeMarkedAt={};
          row.piEpisodeMarkedAt[video]=now;
        }
      });
    }
    var state=row.state||{};
    var active=state.video_id||row._id;
    if(!watched||!state.timeOffset||(!movie&&targets.indexOf(active)<0))return;
    var previous=watchState(media.id,ids), index=ids.indexOf(active);
    var next=index<0?null:ids.slice(index+1).find(function(video){
      var episode=media.liteEpisodes&&media.liteEpisodes[video];
      return episode&&episode.season>0&&(!episode.released||Date.parse(episode.released)<=Date.now())&&
        !previous[video]&&targets.indexOf(video)<0;
    });
    state.video_id=next||active;
    state.timeOffset=next?1:0;
    state.duration=0;
    state.timeWatched=0;
    row.state=state;row.piProgressAt=now;
  },function(error){
    if(error)alert(error.message);
    if(done)done(!error);
  });
};
function piClearViewingHistory(media,targets,done){
  var ids=media.type==='movie'?[media.id]:targets.filter(piIdentifier);
  if(!ids.length)return done(new Error('No episodes were selected.'));
  piUpdateTitle(media,{},function(row,now){
    row.piHistoryCleared=Object.assign({},row.piHistoryCleared);
    ids.forEach(function(video){row.piHistoryCleared[video]=now;});
    if(row.state&&ids.indexOf(row.state.video_id||row._id)>=0){
      row.state.timeOffset=0;row.state.duration=0;row.state.timeWatched=0;row.piProgressAt=now;
    }
    piApplyHistoryClears(row);
  },function(error,item){
    if(!error)ids.forEach(function(video){
      try{localStorage.removeItem('liteProgress:'+media.id+':'+video);}catch(ignore){}
    });
    done(error,item);
  });
}
function piPreference(row){
  if(!row)return 'neutral';
  return ['neutral','liked','disliked'].indexOf(row.piPreference)>=0?row.piPreference:row.piLiked?'liked':'neutral';
}
function piThumb(button,state){
  var down=state==='disliked', neutral=state==='neutral';
  var path='M8 10l4-6c.5-.8 2-.3 2 1l-.5 4H19c1.2 0 2 1 1.7 2.2l-1.6 7c-.2 1-1 1.8-2 1.8H8M4 10h4v10H4z';
  button.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="'+path+
    '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="'+(neutral?'none':'currentColor')+
    '"'+(down?' transform="rotate(180 12 12)"':'')+'/></svg>';
  button.dataset.preference=state;
  button.setAttribute('aria-label',state==='neutral'?'Preference: neutral. Mark liked':down?'Preference: disliked. Clear preference':'Preference: liked. Mark disliked');
}
var piToastTimer=0, piToastRemove=0;
function piToast(message){
  var toast=el('piToast');
  if(!toast){
    toast=node('div','',document.body);toast.id='piToast';
    toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');
  }
  clearTimeout(piToastTimer);clearTimeout(piToastRemove);
  toast.textContent=message;
  toast.classList.add('piToastVisible');
  piToastTimer=setTimeout(function(){
    toast.classList.remove('piToastVisible');
    piToastRemove=setTimeout(function(){toast.textContent='';},220);
  },2000);
}
function piDecorateDetail(m,meta,preview){
  var actions=preview.querySelector('.heroActions');
  if(!actions||actions.querySelector('.piWatched'))return;
  var item=libraryItems.find(function(row){return row._id===m.id;})||piNewItem(m,meta);
  var membership=actions.querySelector('.libraryIcon');
  function toggle(edit,message){
    var buttons=[membership,watched,liked].filter(Boolean);
    buttons.forEach(function(button){button.disabled=true;});
    piUpdateTitle(m,meta,edit,function(err,next){
      buttons.forEach(function(button){button.disabled=false;});
      if(err){alert(err.message);return;}
      item=next;paint();if(message)piToast(message(next));
    });
  }
  if(membership)membership.onclick=function(){
    toggle(function(row,now){var remove=!row.removed&&!row.temp;row.removed=remove;row.temp=false;row.piMembershipAt=now;},function(row){return row.removed?'Removed from Library':'Added to Library';});
  };
  var watched=piButton(actions,'',function(){
    if(m.type==='series'){
      alert('Mark individual episodes from the Episodes section.');return;
    }
    toggle(function(row,now){
      row.piWatched=!piIsWatched(row);row.piWatchedAt=row.piWatched?now:'';
    },function(row){return piIsWatched(row)?'Marked as watched':'Marked as unwatched';});
  });
  var liked=piButton(actions,'',function(){toggle(function(row,now){
    var state=piPreference(row);
    row.piPreference=state==='neutral'?'liked':state==='liked'?'disliked':'neutral';
    row.piLiked=row.piPreference==='liked';row.piLikedAt=row.piLiked?now:'';row.piPreferenceAt=now;
  },function(row){return row.piPreference==='liked'?'Thumbs up saved':row.piPreference==='disliked'?'Thumbs down saved':'Preference cleared';});});
  watched.className='piWatched piCircle';liked.className='piPreference piCircle';
  watched.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="m5 12 4 4L19 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function paint(){
    var member=!item.removed&&!item.temp;
    if(membership){
      membership.setAttribute('aria-pressed',String(member));
      membership.setAttribute('aria-label',member?'Remove from library':'Add to library');
      membership.title=membership.getAttribute('aria-label');
      membership.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="'+
        (member?'m5 12 4 4L19 6':'M5 12h14M12 5v14')+
        '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    watched.setAttribute('aria-label',piIsWatched(item)?'Mark unwatched':'Mark watched');
    watched.setAttribute('aria-pressed',String(piIsWatched(item)));
    piThumb(liked,piPreference(item));
  }
  paint();
}

function piRecently(kind){
  var today=new Date(), start=new Date(today.getTime()-30*86400000);
  var field=kind==='movie'?'primary_release_date':'air_date';
  return 'discover/'+kind+'?sort_by='+(kind==='movie'?'primary_release_date.desc':'popularity.desc')+'&'+field+'.gte='+start.toISOString().slice(0,10)+
    '&'+field+'.lte='+today.toISOString().slice(0,10)+(kind==='movie'?'&region='+pixaSetting('releaseRegion',pixaRegion())+'&with_release_type=2%7C3%7C4':'&include_null_first_air_dates=false');
}
var piCategories=tmdbCategoryOptions;
tmdbCategoryOptions=function(){return piCategories().concat([['Recently Released',piRecently(type==='series'?'tv':'movie')]]);};
function piRank(titles,signals){
  var total=0, policy=pixaPolicy(), counts=Object.create(null);
  signals.forEach(function(signal){
    var weight=pixaSeedWeight(signal,policy);
    if(!weight||!signal.piGenres||!signal.piGenres.length)return;
    total+=Math.abs(weight);
    signal.piGenres.forEach(function(genre){counts[genre]=(counts[genre]||0)+weight/signal.piGenres.length;});
  });
  return titles.map(function(title,index){
    var preferred=String(pixaSetting('genres',pref('piGenres',''))).toLowerCase().split(/\s*,\s*/);
    var score=(title.genres||[]).reduce(function(sum,g){return sum+(counts[g]||0)+(preferred.indexOf(String(g).toLowerCase())>=0?(total||1)*.2:0);},0)/(total||1);
    var regions=pixaDiscovery.codes(pixaSetting('productionRegions',''),/^[A-Z]{2}$/);
    if((title.piOrigins||[]).some(function(country){return regions.indexOf(country)>=0;}))score+=.1;
    title.piExplanation=score>0?'Matches eligible viewing or genre preferences.':'Popular in this catalogue.';
    return {title:title,score:score,index:index};
  }).sort(function(a,b){return b.score-a.score||a.index-b.index;}).map(function(entry){return entry.title;});
}
function piViewingDate(row){
  if(row.type==='movie'&&!piIsWatched(row))return '';
  return row.piWatchedAt||(row.state&&row.state.lastWatched)||'';
}
function piRail(root,title){
  var shelf=node('div','',root);shelf.className='homeShelf';
  shelf.setAttribute('data-shelf',title);
  node('h2',title,shelf);
  var rail=node('div','',shelf);rail.className='shelfRow';
  return rail;
}
function piCard(rail,m,mode){
  var card=node('button','',rail);
  card.className='homeExtraTile piMediaCard';
  card.setAttribute('aria-label',m.name);
  var frame=node('span','',card);frame.className='piArtFrame';
  var label=node('span',m.name,frame);
  var image=node('img','',frame);image.alt='';
  piPosterImage(m,image,label);
  card.onclick=function(){detail(Object.assign({},m));};
  if(mode==='recommend'){
    card.title=m.piExplanation||'Recommendation';
  }
  return card;
}
function piFill(rail,kind,path,recommend,curated,genre){
  var policy=pixaPolicy(), languages=policy.languages;
  var generation=(rail.pixaFillGeneration||0)+1;
  rail.pixaFillGeneration=generation;
  if(recommend||curated||/^discover\//.test(path)){
    if(languages.length===1&&!policy.unknown&&/^discover\//.test(path))path+=(path.indexOf('?')<0?'?':'&')+'with_original_language='+languages[0];
  }
  var page=1, busy=false, finished=false, displayed=Object.create(null);
  function loadPage(){
    if(busy||finished||generation!==rail.pixaFillGeneration||!rail.isConnected||liteNativeIsolating())return;
    busy=true;
    var query=curated?path+(path.indexOf('?')<0?'?':'&')+'page='+page:path;
    (curated?piCollectionFetch:tmdb)(query,function(error,data){
    busy=false;
    if(generation!==rail.pixaFillGeneration||!rail.isConnected||liteNativeIsolating())return;
    if(error){
      var retry=piButton(rail,tmdbKey()?'Retry catalogue':'Set your TMDB API key in Settings',function(){
        retry.remove();loadPage();
      });
      return;
    }
    var providerQuery=new URLSearchParams(query.split('?')[1]);
    var providerID=providerQuery.get('with_watch_providers'), region=providerQuery.get('watch_region');
    if(providerID&&region){
      busy=true;
      pixaIncludedTitles(data.results||[],kind,region,providerID,render,function(){
        return generation===rail.pixaFillGeneration&&rail.isConnected;
      });
    }else render(data.results||[]);
    function render(rows){
    busy=false;
    finished=!curated||page>=Math.min(Number(data.total_pages)||1,500);
    page++;
    var genreList=tmdbGenreLists[kind==='tv'?'series':'movie']||[];
    var titles=rows.filter(function(row){
      return (!genre||(row.genre_ids||[]).indexOf(genre)>=0)&&(!/^(discover|trending)\//.test(path)||pixaDiscovery.eligible(row.original_language,languages,policy.unknown))&&
        !(recommend&&(row.genre_ids||[]).some(function(id){return policy.excludedGenres.indexOf(String(id))>=0;}));
    }).map(function(row){
      var title=piTitle(row,kind);
      title.genres=(row.genre_ids||[]).map(function(id){
        var genre=Array.isArray(genreList)&&genreList.find(function(g){return g.id===id;});return genre&&genre.name;
      }).filter(Boolean);
      return title;
    });
    if(recommend){
      var dismissed=pref('piDismissed',{}), seen=Object.create(null);
      libraryItems.forEach(function(row){if(row.type===(kind==='tv'?'series':'movie')&&(pixaHiddenWatched(row)||piPreference(row)==='disliked')&&row.piTMDB)seen[row.piTMDB]=true;});
      titles=titles.filter(function(title){return !dismissed[title.id]&&!pixaSetting('dismissed:'+title.id,false)&&!seen[piTMDBID(title)]&&
        (!title.piDate||title.piDate<=new Date().toISOString().slice(0,10));});
    }
    if(recommend)titles=piRank(titles,libraryItems.filter(function(row){return row.type===(kind==='tv'?'series':'movie');}));
    titles.forEach(function(title){
      if(displayed[title.id])return;
      displayed[title.id]=true;
      piCard(rail,title,recommend?'recommend':null);
    });
    if(curated&&!finished&&rail.scrollWidth<=rail.clientWidth){
      var more=piButton(rail,'Continue browsing',function(){more.remove();loadPage();});
    }
    }
    });
  }
  if(rail.pixaScrollPage)rail.removeEventListener('scroll',rail.pixaScrollPage);
  if(curated){
    rail.pixaScrollPage=function(){
      if(rail.scrollWidth-rail.scrollLeft-rail.clientWidth<250)loadPage();
    };
    rail.addEventListener('scroll',rail.pixaScrollPage,{passive:true});
  }
  loadPage();
}
buildHome=function(){
  if(liteNativeIsolating()){liteHomeBuildPending=true;return;}
  liteHomeBuildPending=false;
  var root=el('homeCatalogs');root.textContent='';
  el('featuredHome').hidden=true;
  el('homeWatchHistory').hidden=true;
  el('watchlistHome').hidden=true;
  [['Popular Movies','movie','discover/movie?sort_by=popularity.desc'],['Top Rated Movies','movie','discover/movie?sort_by=vote_average.desc&vote_count.gte=300'],
   ['Popular TV Shows','tv','discover/tv?sort_by=popularity.desc'],['Top Rated TV Shows','tv','discover/tv?sort_by=vote_average.desc&vote_count.gte=200'],
   ['Recently Released Movies','movie',piRecently('movie')],['Recently Aired TV Shows','tv',piRecently('tv')]]
    .forEach(function(config){piFill(piRail(root,config[0]),config[1],config[2],false);});
  ['movie','series'].forEach(function(type){
    var rail=piRail(root,type==='movie'?'Recently Watched Movies':'Recently Watched TV Shows');
    libraryItems.filter(function(row){return row.type===type&&piViewingDate(row);})
      .sort(function(a,b){return piViewingDate(b).localeCompare(piViewingDate(a));})
      .slice(0,20).forEach(function(row){piCard(rail,Object.assign({},row,{id:row._id}));});
  });
  piFill(piRail(root,'Recommended for You Movies'),'movie','discover/movie?sort_by=popularity.desc',true);
  piFill(piRail(root,'Recommended for You TV Shows'),'tv','discover/tv?sort_by=popularity.desc',true);
  pixaHomeShelves(root);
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
      return row?(value==='added'?row._ctime:piViewingDate(row))||'':'';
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
var piCollectionLabel=node('label','Curated Collections',piDiscoverPanel);
var piCollectionSelect=node('select','',piCollectionLabel);
piCollectionSelect.className='piCollectionSelect';
node('option','Choose a collection',piCollectionSelect).value='';
var piCollectionResults=node('div','',piDiscoverPanel),piCollectionActions=[];
function piCollection(name,kind,path,recommend){
  var id='permanent-'+kind+'-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  piCollectionActions.push({id:id,name:name,kind:kind,path:path,recommend:recommend});
}
piCollection('Classic Comedies','movie','discover/movie?with_genres=35&primary_release_date.lte=2000-12-31&sort_by=vote_average.desc&vote_count.gte=200',false);
piCollection('Crime Thrillers','movie','discover/movie?with_genres=80,53&sort_by=popularity.desc',false);
piCollection('Family Entertainment','movie','discover/movie?with_genres=10751&sort_by=popularity.desc',false);
piCollection('Sitcoms You May Like','tv','discover/tv?with_genres=35&with_keywords=193171&without_genres=10767,10764,10766,10762&sort_by=popularity.desc',true);
piCollection('Recently Aired Talk Shows','tv',piRecently('tv')+'&with_genres=10767',false);

var piRecommendationSettings=piSettingsCard('Recommendations');
var piLanguages=node('input','',piRecommendationSettings);
piLanguages.setAttribute('aria-label','Preferred original languages');
piLanguages.placeholder='Original languages, e.g. en,fr';
piLanguages.value=pref('piLanguages','en');
piLanguages.onchange=function(){
  var valid=piLanguages.value.toLowerCase().split(/\s*,\s*/).filter(function(code){return /^[a-z]{2}$/.test(code);});
  putPref('piLanguages',valid.join(',')||'en');piLanguages.value=pref('piLanguages','en');piRefreshPersonal();
};
var piGenreInput=node('input','',piRecommendationSettings);
piGenreInput.setAttribute('aria-label','Preferred genres');
piGenreInput.placeholder='Preferred genres, e.g. Comedy, Drama';
piGenreInput.value=pref('piGenres','');
piGenreInput.onchange=function(){putPref('piGenres',piText(piGenreInput.value,200));piRefreshPersonal();};
var piDismissedRows=node('div','',piRecommendationSettings);
piRecommendationSettings.piRender=function(){
  piDismissedRows.textContent='';
  var dismissed=pref('piDismissed',{});
  Object.keys(dismissed).forEach(function(id){
    piButton(piDismissedRows,'Undo dismissal · '+dismissed[id],function(){
      delete dismissed[id];putPref('piDismissed',dismissed);
      piRecommendationSettings.piRender();piRefreshPersonal();
    });
  });
  if(!Object.keys(dismissed).length)node('p','No dismissed titles.',piDismissedRows);
};
piButton(piRecommendationSettings,'Refresh Recommendations',piRefreshPersonal);
piButton(piRecommendationSettings,'Reset Recommendations',function(){
  if(!confirm('Start a new recommendation learning baseline? Languages, genres and all personal records are kept.'))return;
  pixaSet('baseline',new Date().toISOString());
  piRecommendationSettings.piRender();piRefreshPersonal();
});
function piRefreshPersonal(){
  if(liteNativeIsolating())return;
  if(!el('homePanel').hidden)buildHome();else liteHomeBuildPending=true;
  piDiscoverRecommendations();
  if(typeof piRenderCollectionOptions==='function'&&!el('discover').hidden)piRenderCollectionOptions();
}
function piDiscoverRecommendations(){
  pixaRecoverSeedLanguages();
  [['discoverRecommendedMovies','movie'],['discoverRecommendedTV','tv']].forEach(function(config){
    var root=el(config[0]);
    if(!root)return;
    var rail=root.querySelector('.discoverRail');
    if(!rail)return;
    var status=root.querySelector('.discoverStatus');
    if(status)status.hidden=true;
    rail.textContent='';
    piFill(rail,config[1],
      'discover/'+config[1]+'?sort_by=popularity.desc',true);
  });
}
var piLibraryPanel=el('libPanel');
var piLibraryHeader=node('div','',piLibraryPanel);
piLibraryHeader.className='piLibrarySegment';
piLibraryPanel.insertBefore(piLibraryHeader,piLibraryPanel.firstChild);
var piLibraryMain=piLibraryPanel.querySelector('.libraryTop');
var piLibraryResults=el('libraryresults');
var piContinueLibrary=node('div','',piLibraryPanel);
piLibraryPanel.insertBefore(piContinueLibrary,piLibraryResults);
var piLikedPanel=node('div','',piLibraryPanel);
var piLikedKind=node('select','',piLikedPanel), piLikedSort=node('select','',piLikedPanel);
piLikedKind.setAttribute('aria-label','Liked media type');piLikedSort.setAttribute('aria-label','Sort likes');
[['','All'],['movie','Movies'],['series','TV']].forEach(function(option){node('option',option[1],piLikedKind).value=option[0];});
node('option','Recently liked',piLikedSort).value='recent';
node('option','Alphabetical',piLikedSort).value='name';
var piLikedGrid=node('div','',piLikedPanel);
piLikedGrid.className='piPosterGrid';
var piLikedActive=false,piLikedObserver=null;
var piInLibraryTab=piButton(piLibraryHeader,'In Library',function(){piLibraryMode(false);});
var piLikedTab=piButton(piLibraryHeader,'Liked',function(){piLibraryMode(true);});
function piLibraryMode(liked){
  piLikedActive=liked;
  piInLibraryTab.setAttribute('aria-pressed',String(!liked));piLikedTab.setAttribute('aria-pressed',String(liked));
  if(piLibraryMain)piLibraryMain.hidden=liked;
  piLibraryResults.hidden=liked;piContinueLibrary.hidden=liked;piLikedPanel.hidden=!liked;
  piRenderLibraryExtras();
}
function piRenderLibraryExtras(){
  piContinueLibrary.textContent='';
  var rail=piRail(piContinueLibrary,'Continue Watching');
  libraryItems.filter(function(row){
    return row.state&&row.state.video_id&&row.state.timeOffset>1000&&row.state.duration>row.state.timeOffset;
  }).sort(function(a,b){return String(b._mtime).localeCompare(String(a._mtime));}).slice(0,30).forEach(function(row){
    var item=Object.assign({},row,{id:row._id,resumeVideo:row.state.video_id,quickResume:true});
    piCard(rail,item);
  });
  if(!rail.children.length)node('p','No unfinished playback.',rail);
  pixaLibraryRows(piContinueLibrary);
  if(!piLikedActive)return;
  if(piLikedObserver)piLikedObserver.disconnect();
  piLikedGrid.textContent='';
  var titles=libraryItems.filter(function(row){return row.piLiked&&(!piLikedKind.value||piLikedKind.value===row.type);});
  titles.sort(function(a,b){return piLikedSort.value==='name'?a.name.localeCompare(b.name):
    (b.piLikedAt||b._mtime||'').localeCompare(a.piLikedAt||a._mtime||'');});
  if(!titles.length){node('p','No liked titles in this view.',piLikedGrid);return;}
  var offset=0, sentinel=node('div','',piLikedGrid);
  function batch(){
    titles.slice(offset,offset+24).forEach(function(row){
      var tile=node('div','',piLikedGrid);piLikedGrid.insertBefore(tile,sentinel);
      piCard(tile,Object.assign({},row,{id:row._id}),'liked');
    });
    offset+=24;
    if(offset>=titles.length){
      sentinel.remove();if(piLikedObserver)piLikedObserver.disconnect();
    }
  }
  batch();
  if(offset<titles.length&&window.IntersectionObserver){
    piLikedObserver=new IntersectionObserver(function(entries){if(entries[0].isIntersecting)batch();},{rootMargin:'180px'});
    piLikedObserver.observe(sentinel);
  }else if(offset<titles.length)piButton(sentinel,'Show more',batch);
}
piLikedKind.onchange=piLikedSort.onchange=piRenderLibraryExtras;
piLibraryMode(false);
[
  ['Feel-Good Movies','movie','with_genres=35,10751'],
  ['Hollywood Classics','movie','with_origin_country=US&primary_release_date.lte=1979-12-31&vote_count.gte=300'],
  ['Science Fiction','movie','with_genres=878&vote_count.gte=300'],
  ['Psychological Thrillers','movie','with_genres=53&with_keywords=12565'],
  ['Action Classics','movie','with_genres=28&primary_release_date.lte=1999-12-31&vote_count.gte=200'],
  ['Hidden Gems','movie','vote_average.gte=7&vote_count.gte=100&vote_count.lte=700'],
  ['Based on True Stories','movie','with_keywords=9672'],
  ['Romantic Comedies','movie','with_genres=35,10749'],
  ['Adventure Movies','movie','with_genres=12'],
  ['Mystery Movies','movie','with_genres=9648'],
  ['Weekend Movies','movie','with_genres=12|35&with_runtime.lte=120'],
  ['Best of the 1990s','movie','primary_release_date.gte=1990-01-01&primary_release_date.lte=1999-12-31&vote_count.gte=200'],
  ['Best of the 2000s','movie','primary_release_date.gte=2000-01-01&primary_release_date.lte=2009-12-31&vote_count.gte=200'],
  ['Best of the 2010s','movie','primary_release_date.gte=2010-01-01&primary_release_date.lte=2019-12-31&vote_count.gte=200'],
  ['Classic Sitcoms','tv','with_genres=35&with_keywords=193171&without_genres=10767,10764,10766,10762&first_air_date.lte=1999-12-31'],
  ['Family Sitcoms','tv','with_genres=35,10751&with_keywords=193171&without_genres=10767,10764,10766,10762'],
  ['TV Dramas','tv','with_genres=18&vote_count.gte=200'],
  ['Mystery TV','tv','with_genres=9648&without_genres=10764'],
  ['Crime TV','tv','with_genres=80&without_genres=10764'],
  ['Documentary Films','movie','with_genres=99&vote_count.gte=100'],
  ['Animation','movie','with_genres=16&vote_count.gte=100'],
  ['Music on Film','movie','with_genres=10402&vote_count.gte=100']
].forEach(function(row){
  piCollection(row[0],row[1],'discover/'+row[1]+'?'+row[2]+'&sort_by=vote_average.desc',false);
});
