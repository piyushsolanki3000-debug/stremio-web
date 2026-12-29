var piSubtitleCard=piSettingsCard('Subtitles');
var piSubtitleMessage=node('p','OpenSubtitles.com · use your own API key. Search is optional.',piSubtitleCard);
var piAutoSubtitle=node('input','',node('label','Automatically select subtitles',piSubtitleCard));
piAutoSubtitle.type='checkbox';
piAutoSubtitle.checked=pref('piAutoSubtitles','on')!=='off';
piAutoSubtitle.onchange=function(){putPref('piAutoSubtitles',piAutoSubtitle.checked?'on':'off');};
var piSubtitleLanguages=node('input','',node('label','Preferred languages',piSubtitleCard));
piSubtitleLanguages.value=pref('piSubtitleLanguages','en');
piSubtitleLanguages.onchange=function(){
  var languages=piSubtitleLanguages.value.trim().toLowerCase().split(/\s*,\s*/).filter(function(code){return /^[a-z]{2,3}$/.test(code);}).slice(0,5).join(',')||'en';
  putPref('piSubtitleLanguages',languages);piSubtitleLanguages.value=languages;
  piSubSearchCache=Object.create(null);
};
var piSubtitleQuota=null, piSubSearchCache=Object.create(null), piSubTextCache=Object.create(null), piSubFile=null;
function piSubConfiguration(key,done){
  piData('subtitlePut',key?{key:key}:{},function(error){
    if(!error){piSubSearchCache=Object.create(null);piSubTextCache=Object.create(null);piSubtitleQuota=null;}
    done(error);
  });
}
piButton(piSubtitleCard,'Set OpenSubtitles API Key',piSecretEntry(piSubtitleCard,'Save key','OpenSubtitles.com API key',function(key){
  piSubConfiguration(key,function(e){piSubtitleMessage.textContent=e?e.message:'API key saved securely.';});
}));
var piSubUser=node('input','',node('label','Optional OpenSubtitles username',piSubtitleCard));
piSubUser.autocomplete='off';
var piSubPass=node('input','',node('label','OpenSubtitles password',piSubtitleCard));
piSubPass.type='password';piSubPass.autocomplete='off';
piButton(piSubtitleCard,'Sign in to OpenSubtitles',function(){
  var username=piSubUser.value.trim(), password=piSubPass.value;
  piSubPass.value='';
  if(!username||!password){piSubtitleMessage.textContent='Enter your OpenSubtitles username and password.';return;}
  piSubtitleMessage.textContent='Signing in…';
  piData('osLogin',{username:username,password:password},function(error){
    if(!error)piSubSearchCache=Object.create(null);
    piSubtitleMessage.textContent=error?error.message:'Signed in. The session is saved securely.';
  });
});
piButton(piSubtitleCard,'Test connection',function(){
  piSubtitleMessage.textContent='Testing OpenSubtitles…';
  piData('osTest',{},function(error){
    piSubtitleMessage.textContent=error?error.message:'Connected. Remaining download quota is reported after a download.';
  });
});
piButton(piSubtitleCard,'Disconnect',function(){
  piSubConfiguration('',function(e){piSubtitleMessage.textContent=e?e.message:'Disconnected.';});
});
var piSubLocalInput=node('input','',piSubtitleCard);
piSubLocalInput.type='file';piSubLocalInput.accept='.srt,application/x-subrip,text/plain';piSubLocalInput.hidden=true;
piButton(piSubtitleCard,'Choose local SRT for next playback',function(){piSubLocalInput.value='';piSubLocalInput.click();});
piSubLocalInput.onchange=function(){
  var file=piSubLocalInput.files[0];
  if(!file)return;
  if(file.size>2*1024*1024){piSubtitleMessage.textContent='SRT exceeds 2 MB.';return;}
  var reader=new FileReader();
  reader.onload=function(){
    if(!piSRTCues(reader.result).length){piSubtitleMessage.textContent='No valid SRT cues in this file.';return;}
    piSubFile=String(reader.result);
    piSubtitleMessage.textContent='Local SRT ready. Select it in External tracks during playback.';
  };
  reader.onerror=function(){piSubtitleMessage.textContent='Could not open the SRT file.';};
  reader.readAsText(file);
};
function piSRTCues(text){
  return String(text||'').replace(/\r/g,'').split(/\n\s*\n/).slice(0,20000).map(function(block){
    var lines=block.split('\n');
    for(var i=0;i<Math.min(3,lines.length);i++){
      var time=lines[i].match(/([\d:]+[.,]\d+)\s*-->\s*([\d:]+[.,]\d+)/);
      if(time)return {start:stamp(time[1]),end:stamp(time[2]),text:lines.slice(i+1).join('\n').replace(/<[^>]*>/g,'').trim()};
    }
    return null;
  }).filter(function(cue){return cue&&isFinite(cue.start)&&isFinite(cue.end)&&cue.end>cue.start&&cue.text.trim();})
    .sort(function(a,b){return a.start-b.start;});
}
function piSubtitleQuery(type,id,source){
  var query={languages:pref('piSubtitleLanguages','en'),type:type==='series'?'episode':'movie'};
  var match=/^(tt\d+|tmdb:(?:movie|tv):\d+)(?::(\d+):(\d+))?$/.exec(id||'');
  if(!match){
    var name=String(source.behaviorHints&&source.behaviorHints.filename||'').replace(/\.(mkv|mp4|m4v)$/i,'');
    if(!name)return null;
    query.query=name.replace(/[._]+/g,' ').slice(0,140);
    return query;
  }
  var prefix=type==='series'?'parent_':'';
  if(/^tt/.test(match[1]))query[prefix+'imdb_id']=match[1].slice(2);else query[prefix+'tmdb_id']=match[1].split(':')[2];
  if(match[2]&&match[3]){query.season_number=match[2];query.episode_number=match[3];}
  var hash=source.behaviorHints&&source.behaviorHints.videoHash;
  if(/^[0-9a-f]{16}$/i.test(hash||''))query.moviehash=hash;
  return query;
}
function piReleaseFingerprint(value){
  var name=String(value||'').split(/[\\/]/).pop().toLowerCase().replace(/\.(mkv|mp4|m4v|srt|ass|vtt)$/,'');
  var match=/(?:^|[^a-z0-9])s(\d{1,2})e(\d{1,3})(?:[^a-z0-9]|$)/i.exec(name);
  var group=/-([a-z0-9]{2,18})$/i.exec(name);
  return {name:name.replace(/[^a-z0-9]/g,''),season:match?Number(match[1]):null,episode:match?Number(match[2]):null,
    group:group?group[1]:'',source:(name.match(/web[ ._-]?dl|web[ ._-]?rip|blu[ ._-]?ray|bdrip|hdtv/)||[''])[0].replace(/[^a-z]/g,''),
    resolution:(name.match(/(?:480|720|1080|2160)p/)||[''])[0],
    edition:(name.match(/extended|directors[ ._-]?cut|theatrical|remastered/)||[''])[0]};
}
function piSubtitleSourceName(source){
  var hints=source.behaviorHints||{};
  if(hints.filename)return hints.filename;
  var name=String(source.url||'').split(/[?#]/)[0].split('/').pop();
  try{name=decodeURIComponent(name);}catch(ignore){}
  return /\.(?:mkv|mp4|m4v)$/i.test(name)?name:'';
}
function piSubtitleRows(result,source,query){
  var video=piReleaseFingerprint(piSubtitleSourceName(source)), expected=query||{};
  var wanted=String(expected.languages||pref('piSubtitleLanguages','en')).split(',');
  var seen=Object.create(null);
  return (result&&Array.isArray(result.data)?result.data:[]).reduce(function(out,row){
    var a=row.attributes||{}, file=Array.isArray(a.files)&&a.files[0], details=a.feature_details||{};
    if(!file||!Number.isSafeInteger(file.file_id)||file.file_id<1||seen[file.file_id])return out;
    var lang=String(a.language||'').toLowerCase(), language=wanted.indexOf(lang);
    if(language<0)return out;
    var release=String(a.release||file.file_name||'').slice(0,96), fingerprint=piReleaseFingerprint(release);
    var season=expected.season_number!=null?Number(expected.season_number):video.season;
    var episode=expected.episode_number!=null?Number(expected.episode_number):video.episode;
    if((season!=null&&((fingerprint.season!=null&&fingerprint.season!==season)||
        (details.season_number!=null&&Number(details.season_number)!==season)))||
       (episode!=null&&((fingerprint.episode!=null&&fingerprint.episode!==episode)||
        (details.episode_number!=null&&Number(details.episode_number)!==episode))))return out;
    if(expected.imdb_id&&details.imdb_id&&Number(expected.imdb_id)!==Number(details.imdb_id))return out;
    if(expected.parent_imdb_id&&details.parent_imdb_id&&Number(expected.parent_imdb_id)!==Number(details.parent_imdb_id))return out;
    seen[file.file_id]=true;
    var fileName=piReleaseFingerprint(file.file_name);
    var exactRelease=!!(video.name&&(fingerprint.name===video.name||fileName.name===video.name));
    var editionConflict=video.edition!==fingerprint.edition&&(video.edition||fingerprint.edition);
    var rank=(a.moviehash_match===true?50000:0)+(wanted.length-language)*3000+
      (exactRelease?2000:0)-(editionConflict?2200:0)+(video.group&&fingerprint.group===video.group?900:0)+
      (video.source&&fingerprint.source===video.source?450:0)+(video.resolution&&fingerprint.resolution===video.resolution?200:0)+
      (video.edition&&fingerprint.edition===video.edition?150:0)+(a.from_trusted?100:0)+
      Math.min(Number(a.download_count)||0,99);
    var strong=a.moviehash_match===true||exactRelease;
    out.push({id:file.file_id,label:lang+' · '+release,rank:rank,strong:strong});return out;
  },[]).sort(function(a,b){return b.rank-a.rank;}).slice(0,25);
}
function piAddSubtitleOption(label,value,disabled){
  var select=el('subtitleSelect');
  if(Array.prototype.some.call(select.options,function(option){return option.value===value;}))return;
  var option=node('option',label,select);option.value=value;option.disabled=!!disabled;
}
var piSubtitleSession=null, piEmbeddedTimer=0;
function piEmbeddedLanguage(name,preferred){
  var values={en:'en|eng|english',fr:'fr|fra|fre|french',es:'es|spa|spanish',
    de:'de|deu|ger|german',hi:'hi|hin|hindi',ta:'ta|tam|tamil',ja:'ja|jpn|japanese',
    ko:'ko|kor|korean',it:'it|ita|italian',pt:'pt|por|portuguese'};
  var safe=values[preferred]||(/^[a-z]{2,3}$/.test(preferred)?preferred:'');
  return safe&&new RegExp('(^|[^a-z])(?:'+safe+')([^a-z]|$)','i').test(String(name||''));
}
function piEmbeddedFallback(){
  var session=piSubtitleSession, state=playingRecord&&playingRecord.native;
  if(!session||!session.settled||session.requested||subtitleGeneration!==session.generation||
     subtitleFetch!==session.initialFetch||session.manual||el('subtitleSelect').value||
     pref('piAutoSubtitles','on')==='off'||!state||state.phase!=='ready')return;
  session.requested=true;
  session.token=state.token;
  nativeControl('embeddedSubtitles');
}
function piSettleSubtitleSearch(session){
  if(piSubtitleSession!==session)return;
  session.settled=true;
  clearTimeout(piEmbeddedTimer);
  piEmbeddedTimer=setTimeout(piEmbeddedFallback,1800);
}
document.addEventListener('change',function(event){
  if(piSubtitleSession&&(event.target.id==='subtitleSelect'||event.target.id==='liteEmbeddedSubtitleSelect'))
    piSubtitleSession.manual=true;
},true);
var piNativeEmbeddedReply=window.liteNativeEmbeddedSubtitles;
window.liteNativeEmbeddedSubtitles=function(token,tracks){
  if(piNativeEmbeddedReply)piNativeEmbeddedReply(token,tracks);
  var session=piSubtitleSession, state=playingRecord&&playingRecord.native;
  if(!session||!state||session.token!==token||state.token!==token||session.manual||
     subtitleFetch!==session.initialFetch||subtitleGeneration!==session.generation||
     el('subtitleSelect').value||pref('piAutoSubtitles','on')==='off'||!Array.isArray(tracks))return;
  var selected=null, languages=pref('piSubtitleLanguages','en').split(',');
  languages.some(function(lang){
    selected=tracks.find(function(track){return Number(track.id)>=0&&piEmbeddedLanguage(track.name,lang);});
    return !!selected;
  });
  if(!selected)return;
  fetchSubs('',true);
  state.embeddedSubtitle=Number(selected.id);
  nativeSend('control',{command:'selectEmbeddedSubtitle',token:token,track:state.embeddedSubtitle});
  var select=el('liteEmbeddedSubtitleSelect');
  if(select)select.value=String(selected.id);
};
var piPreviousPlaybackEvents=window.liteNativePlayback;
window.liteNativePlayback=function(token,event,time,duration,sequence){
  if(piPreviousPlaybackEvents)piPreviousPlaybackEvents(token,event,time,duration,sequence);
  if(event==='ready'&&piSubtitleSession&&piSubtitleSession.settled&&!piSubtitleSession.requested){
    clearTimeout(piEmbeddedTimer);
    piEmbeddedTimer=setTimeout(piEmbeddedFallback,1800);
  }
};
var piPreviousSubtitleSearch=loadSubtitleSources;
loadSubtitleSources=function(type,id,source){
  piPreviousSubtitleSearch(type,id,source);
  var generation=subtitleGeneration, initialFetch=subtitleFetch, query=piSubtitleQuery(type,id,source);
  clearTimeout(piEmbeddedTimer);
  var session={generation:generation,initialFetch:initialFetch};
  piSubtitleSession=session;
  if(piSubFile)piAddSubtitleOption('Local SRT','pi-local-srt');
  if(!query){piSettleSubtitleSearch(session);return;}
  piData('subtitleGet',null,function(error,configuration){
    if(generation!==subtitleGeneration)return;
    if(error||!configuration||!configuration.key){piSettleSubtitleSearch(session);return;}
    var key=JSON.stringify(query), hit=piSubSearchCache[key];
    function add(error,data){
      if(generation!==subtitleGeneration)return;
      if(error){piAddSubtitleOption(error.message,'pi-os-unavailable',true);piSettleSubtitleSearch(session);return;}
      var rows=piSubtitleRows(data,source,query);
      if(!rows.length)piAddSubtitleOption('OpenSubtitles · no matches','pi-os-empty',true);
      rows.forEach(function(row,index){piAddSubtitleOption('OpenSubtitles · '+(index===0?(row.strong?'Best match · ':'Best available · '):'')+row.label,'pi-os:'+row.id);});
      var select=el('subtitleSelect');
      if(rows.length&&pref('piAutoSubtitles','on')!=='off'&&subtitleFetch===initialFetch&&!select.value&&!session.manual){
        select.value='pi-os:'+rows[0].id;
        session.automatic=select.value;
        fetchSubs(select.value);
      }else if(!select.value)piSettleSubtitleSearch(session);
    }
    if(hit&&hit.result&&Date.now()-hit.at<15*60000){add(null,hit.result);return;}
    if(hit&&hit.pending){hit.pending.push(add);return;}
    var all=Object.keys(piSubSearchCache);
    if(all.length>=16)delete piSubSearchCache[all[0]];
    var job={pending:[add]};piSubSearchCache[key]=job;
    function finish(error,result){
      if(error)delete piSubSearchCache[key];else piSubSearchCache[key]={result:result,at:Date.now()};
      job.pending.forEach(function(cb){cb(error,result);});
    }
    piData('osSearch',query,function(error,result){
      var name=piSubtitleSourceName(source).replace(/\.(mkv|mp4|m4v)$/i,'');
      if(error||piSubtitleRows(result,source,query).length||!name||query.query||generation!==subtitleGeneration){
        finish(error,result);return;
      }
      var fallback={query:name.replace(/[._]+/g,' ').slice(0,140),languages:query.languages,type:query.type};
      if(query.season_number){fallback.season_number=query.season_number;fallback.episode_number=query.episode_number;}
      piData('osSearch',fallback,finish);
    });
  });
};
var piSubDownloadPending=Object.create(null);
var piPreviousFetchSubs=fetchSubs;
fetchSubs=function(url,keepEmbedded){
  if(!/^pi-(?:local-srt|os:\d+)$/.test(url||''))return piPreviousFetchSubs(url,keepEmbedded);
  piPreviousFetchSubs('',keepEmbedded);
  var generation=subtitleFetch;
  function install(error,text){
    if(generation!==subtitleFetch)return;
    cues=error?[]:piSRTCues(text);
    if(!cues.length&&piSubtitleSession&&piSubtitleSession.automatic===url&&
       !piSubtitleSession.manual&&el('subtitleSelect').value===url){
      var session=piSubtitleSession;
      el('subtitleSelect').value='';
      session.initialFetch=subtitleFetch;
      piSettleSubtitleSearch(session);
    }
    if(error){el('subtitleStatus').textContent=error.message;return;}
    liteLoadedSubtitle=cues.length?url:'';
    el('subtitleStatus').textContent=cues.length?cues.length+' subtitle cues loaded':'No readable SRT cues.';
    rebuildNativeSubs();
  }
  if(url==='pi-local-srt'){install(null,piSubFile);return;}
  if(piSubTextCache[url]){install(null,piSubTextCache[url]);return;}
  el('subtitleStatus').textContent='Downloading selected subtitle…';
  if(piSubDownloadPending[url]){piSubDownloadPending[url].push(install);return;}
  piSubDownloadPending[url]=[install];
  piData('osDownload',{id:Number(url.slice(6))},function(error,result){
    var callbacks=piSubDownloadPending[url];delete piSubDownloadPending[url];
    if(error){callbacks.forEach(function(cb){cb(error);});return;}
    var entries=Object.keys(piSubTextCache);if(entries.length>=6)delete piSubTextCache[entries[0]];
    piSubTextCache[url]=result.text;
    piSubtitleQuota=result.remaining;
    if(typeof piSubtitleQuota==='number')piSubtitleMessage.textContent=piSubtitleQuota+' downloads remaining.';
    callbacks.forEach(function(cb){cb(null,result.text);});
  });
};
