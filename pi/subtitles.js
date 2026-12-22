var piSubtitleCard=piSettingsCard('Subtitles');
var piSubtitleMessage=node('p','OpenSubtitles.com · use your own API key. Search is optional.',piSubtitleCard);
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
function piSubtitleRows(result,source){
  var suggested=String((source.behaviorHints||{}).filename||'').toLowerCase().replace(/\.(mkv|mp4)$/,'');
  var seen=Object.create(null);
  return (Array.isArray(result.data)?result.data:[]).reduce(function(out,row){
    var a=row.attributes||{}, file=Array.isArray(a.files)&&a.files[0];
    if(!file||!Number.isSafeInteger(file.file_id)||file.file_id<1||seen[file.file_id])return out;
    seen[file.file_id]=true;
    var release=String(a.release||file.file_name||'').slice(0,96);
    var rank=(a.moviehash_match?10000:0)+(suggested&&release.toLowerCase().indexOf(suggested)>=0?5000:0)+
      Math.min(Number(a.download_count)||0,1000);
    out.push({id:file.file_id,label:String(a.language||'Subtitle')+' · '+release,rank:rank});return out;
  },[]).sort(function(a,b){return b.rank-a.rank;}).slice(0,25);
}
function piAddSubtitleOption(label,value,disabled){
  var select=el('subtitleSelect');
  if(Array.prototype.some.call(select.options,function(option){return option.value===value;}))return;
  var option=node('option',label,select);option.value=value;option.disabled=!!disabled;
}
var piPreviousSubtitleSearch=loadSubtitleSources;
loadSubtitleSources=function(type,id,source){
  piPreviousSubtitleSearch(type,id,source);
  var generation=subtitleGeneration, query=piSubtitleQuery(type,id,source);
  if(piSubFile)piAddSubtitleOption('Local SRT','pi-local-srt');
  if(!query)return;
  piData('subtitleGet',null,function(error,configuration){
    if(error||!configuration.key||generation!==subtitleGeneration)return;
    var key=JSON.stringify(query), hit=piSubSearchCache[key];
    function add(error,data){
      if(generation!==subtitleGeneration)return;
      if(error){piAddSubtitleOption(error.message,'pi-os-unavailable',true);return;}
      var rows=piSubtitleRows(data,source);
      if(!rows.length)piAddSubtitleOption('OpenSubtitles · no matches','pi-os-empty',true);
      rows.forEach(function(row){piAddSubtitleOption('OpenSubtitles · '+row.label,'pi-os:'+row.id);});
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
      var name=String((source.behaviorHints||{}).filename||'').replace(/\.(mkv|mp4|m4v)$/i,'');
      if(error||piSubtitleRows(result,source).length||!name||query.query||generation!==subtitleGeneration){
        finish(error,result);return;
      }
      var fallback={query:name.replace(/[._]+/g,' ').slice(0,140),languages:query.languages,type:query.type};
      if(query.season_number){fallback.season_number=query.season_number;fallback.episode_number=query.episode_number;}
      piData('osSearch',fallback,finish);
    });
  });
};
var piPreviousFetchSubs=fetchSubs;
fetchSubs=function(url,keepEmbedded){
  if(!/^pi-(?:local-srt|os:\d+)$/.test(url||''))return piPreviousFetchSubs(url,keepEmbedded);
  piPreviousFetchSubs('',keepEmbedded);
  var generation=subtitleFetch;
  function install(error,text){
    if(generation!==subtitleFetch)return;
    if(error){el('subtitleStatus').textContent=error.message;return;}
    cues=piSRTCues(text);liteLoadedSubtitle=url;
    el('subtitleStatus').textContent=cues.length?cues.length+' subtitle cues loaded':'No readable SRT cues.';
    rebuildNativeSubs();
  }
  if(url==='pi-local-srt'){install(null,piSubFile);return;}
  if(piSubTextCache[url]){install(null,piSubTextCache[url]);return;}
  el('subtitleStatus').textContent='Downloading selected subtitle…';
  piData('osDownload',{id:Number(url.slice(6))},function(error,result){
    if(error){install(error);return;}
    var entries=Object.keys(piSubTextCache);if(entries.length>=6)delete piSubTextCache[entries[0]];
    piSubTextCache[url]=result.text;
    piSubtitleQuota=result.remaining;
    if(typeof piSubtitleQuota==='number')piSubtitleMessage.textContent=piSubtitleQuota+' downloads remaining.';
    install(null,result.text);
  });
};
