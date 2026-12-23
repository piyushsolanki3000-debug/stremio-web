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

var piMacSearch=null;
function piMacCancelSearch(){
  if(!piMacSearch)return;
  piMacSearch.abort();piMacSearch=null;
}
function piMacRequestSearch(path,page,done){
  var xhr=new XMLHttpRequest();
  piMacSearch=xhr;
  xhr.open('GET','https://api.themoviedb.org/3/'+path+'&page='+page+'&api_key='+encodeURIComponent(tmdbKey()));
  xhr.timeout=15000;
  xhr.onload=function(){
    if(piMacSearch!==xhr)return;
    piMacSearch=null;
    var response;
    try{if(xhr.status===200)response=JSON.parse(xhr.responseText);}catch(error){}
    if(!response||!Array.isArray(response.results))done(new Error('Search unavailable'));
    else done(null,response);
  };
  xhr.onerror=xhr.ontimeout=function(){
    if(piMacSearch!==xhr)return;
    piMacSearch=null;done(new Error('Search unavailable'));
  };
  xhr.send();
}
