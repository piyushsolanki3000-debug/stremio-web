var pixaAbout=piSettingsCard('About Pixa');
node('h2','Pixa',pixaAbout);
node('p','Your Personal Media Hub',pixaAbout);
node('p','Version 0.6.0 — Web Build 1',pixaAbout);
node('p','Metadata and artwork provided by TMDB. Pixa is not endorsed or certified by TMDB.',pixaAbout);
var pixaNotices=node('a','Third-party notices',pixaAbout);pixaNotices.href='./ThirdPartyNotices.txt';
var pixaLicences=node('a','Source license',pixaAbout);pixaLicences.href='./LICENSE.md';
node('p','Browser credentials are stored locally in IndexedDB. This is browser storage, not a system Keychain. Use a trusted browser profile and export a backup before clearing site data.',pixaAbout);
var pixaDiagnostics=piSettingsCard('Artwork and storage');
var pixaStats=node('p','Service worker diagnostics will appear when available.',pixaDiagnostics);
function pixaArtworkCommand(action){
  if(!navigator.serviceWorker||!navigator.serviceWorker.controller){
    pixaStats.textContent='Artwork diagnostics require an active service worker. The browser HTTP cache remains available.';
    return;
  }
  var port=new MessageChannel();
  port.port1.onmessage=function(event){
    var stats=event.data;
    pixaStats.textContent=stats.error||('Cache entries: '+stats.entries+' · Hits: '+stats.hits+
      ' · Network requests: '+stats.network+' · Average fetch: '+stats.averageMs+' ms');
    port.port1.close();
  };
  navigator.serviceWorker.controller.postMessage({action:action},[port.port2]);
}
pixaDiagnostics.piRender=function(){pixaArtworkCommand('stats');};
piButton(pixaDiagnostics,'Clear Artwork Cache',function(){pixaArtworkCommand('clear');});
var pixaPlaybackQuality=node('select','',node('label','Preferred automatic quality',piSettingsCard('Web Playback Quality')));
[['1080p','1080p (balanced)'],['720p','720p'],['2160p','4K where supported']].forEach(function(row){
  node('option',row[1],pixaPlaybackQuality).value=row[0];
});
pixaPlaybackQuality.value=pref('pixaQuality','1080p');
pixaPlaybackQuality.onchange=function(){putPref('pixaQuality',pixaPlaybackQuality.value);};
function piMacQualityMatch(quality){return String(quality).toLowerCase()===pref('pixaQuality','1080p');}
function pixaLegacy(){return /(?:CPU OS|iPhone OS) 12_/.test(navigator.userAgent);}
function pixaCanAttempt(info,label){
  if(!info.format)return !pixaLegacy();
  if(pixaLegacy()||el('compat').checked)return info.format==='mp4'&&info.height<=1080&&!info.unsupported;
  if(info.format==='mp4'){
    if(/\b(?:hevc|h[._ -]?265|x265|hvc1|hev1|dolby[._ -]?vision|dovi)\b/i.test(label||''))
      return !!v.canPlayType('video/mp4; codecs="hvc1.1.6.L120.90"');
    return !!v.canPlayType('video/mp4');
  }
  if(info.format==='mkv')return !!v.canPlayType('video/x-matroska; codecs="avc1.640028"')||!!v.canPlayType('video/x-matroska');
  if(info.format==='hls')return !!v.canPlayType('application/vnd.apple.mpegurl');
  return false;
}
pixaDB.catch(function(error){
  var note=node('p',error.message,document.body);
  note.className='pixa-storage-warning';note.setAttribute('role','alert');
});
