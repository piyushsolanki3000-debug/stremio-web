window.piMacForeground=function(){piCloudSchedule();};
window.piMacSetTMDB=function(key){piMacTMDB=key||'';configState();};
piNativeAsync('tmdbGet',null).then(function(settings){
  if(settings.key){piMacSetTMDB(settings.key);if(!el('homePanel').hidden)buildHome();}
}).catch(function(){});

var piMacQuality=node('select','',node('label','Preferred automatic quality',piSettingsCard('Mac Playback Quality')));
[['1080p','1080p (balanced)'],['720p','720p'],['2160p','4K where compatible']].forEach(function(row){
  node('option',row[1],piMacQuality).value=row[0];
});
piMacQuality.value=pref('piMacQuality','1080p');
piMacQuality.onchange=function(){putPref('piMacQuality',piMacQuality.value);};
function piMacQualityMatch(quality){return String(quality).toLowerCase()===pref('piMacQuality','1080p');}

document.addEventListener('keydown',function(event){
  if(event.defaultPrevented||event.isComposing||!event.metaKey||event.altKey||event.shiftKey||
    event.key.toLowerCase()!=='f'||!el('player').hidden||
    event.target.closest('input,textarea,select,[contenteditable]'))return;
  event.preventDefault();el('homeSearchToggle').click();el('homeSearch').focus();
});
var piMacCache=piSettingsCard('Artwork Cache'),piMacCacheStatus=node('p','',piMacCache);
function piMacCacheStats(){
  piNativeAsync('artworkStats',null).then(function(stats){
    piMacCacheStatus.textContent='Memory hits: '+piMacArtworkHits+' · Disk hits: '+stats.diskHits+
      ' · Downloads: '+stats.downloads+' · Disk: '+(stats.bytes/1048576).toFixed(1)+
      ' MB · Average native loading: '+stats.averageMs+' ms';
  }).catch(function(error){piMacCacheStatus.textContent=error.message;});
}
piMacCache.piRender=piMacCacheStats;
piButton(piMacCache,'Clear Artwork Cache',function(){
  piNativeAsync('artworkClear',null).then(function(){
    piWarmPosters.clear();piWarmPostersSize=0;piMacArtworkHits=0;piMacCacheStats();
  }).catch(function(error){piMacCacheStatus.textContent=error.message;});
});
var piMacArtworkHits=0,piMacThumbnail=piThumbnail;
piThumbnail=function(url,done){if(piWarmPosters.has(url))piMacArtworkHits++;piMacThumbnail(url,done);};
window.piMacNotice=function(message){piToast(message);};

var piMacSearch=new Set(), piMacSearchCache=new Map();
function piMacCancelSearch(){
  clearTimeout(homeSearchTimer);
  piMacSearch.forEach(function(current){piMacSearch.delete(current);current.cancel();});
}
function piMacRequestSearch(path,page,done){
  var key=tmdbKey(), xhr, timer;
  if(!key){done(new Error('Add your TMDB API key in Settings.'));return;}
  var cacheId=key+'|'+path+'|'+page, cached=piMacSearchCache.get(cacheId);
  if(cached&&Date.now()-cached.at<300000){done(null,cached.response);return;}
  var current={
    cancel:function(){
      clearTimeout(timer);
      if(xhr)try{xhr.abort();}catch(error){}
    }
  };
  piMacSearch.add(current);
  function finish(error,response){
    if(!piMacSearch.delete(current))return;
    clearTimeout(timer);
    if(!error){
      if(piMacSearchCache.size>=48)piMacSearchCache.delete(piMacSearchCache.keys().next().value);
      piMacSearchCache.set(cacheId,{at:Date.now(),response:response});
    }
    done(error,response);
  }
  function fail(message){finish(new Error(message));}
  try{
    xhr=new XMLHttpRequest();
    xhr.open('GET','https://api.themoviedb.org/3/'+path+(path.indexOf('?')<0?'?':'&')+
      'page='+page+'&api_key='+encodeURIComponent(key),true);
    xhr.timeout=10000;
    xhr.onload=function(){
      if(xhr.status===401||xhr.status===403){fail('TMDB authentication failed. Check your key in Settings.');return;}
      if(xhr.status===429){fail('TMDB is rate limiting requests. Wait a moment and retry.');return;}
      if(xhr.status<200||xhr.status>=300){fail('TMDB search failed. Try again.');return;}
      var data;
      try{data=JSON.parse(xhr.responseText);}catch(error){}
      if(!data||!Array.isArray(data.results)){fail('TMDB returned an invalid search response.');return;}
      finish(null,data);
    };
    xhr.onerror=function(){fail('Search could not connect. Check your internet connection.');};
    xhr.onabort=function(){fail('Search was interrupted. Try again.');};
    xhr.ontimeout=function(){fail('Search timed out. Try again.');};
    timer=setTimeout(function(){fail('Search timed out. Try again.');current.cancel();},11000);
    xhr.send();
  }catch(error){fail('Search could not start. Try again.');}
}
