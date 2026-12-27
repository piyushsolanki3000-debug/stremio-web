// iPad progress policy. The existing player, record database and cloud schema own storage.
var pixaProgress=(function(){
  function date(value){return Date.parse(value||'')||0;}
  function evidence(row,video){
    if(!row||!video)return {watched:false,at:0};
    var explicit=(row.piEpisodes||{})[video], newest=0;
    var alias=row.type==='series'&&row.piTMDB&&video.indexOf(row._id+':')===0?'tmdb:tv:'+row.piTMDB+video.slice(row._id.length):null;
    if(explicit===undefined&&alias)explicit=(row.piEpisodes||{})[alias];
    (row.piHistory||[]).forEach(function(event){
      if(event.video===video||alias&&event.video===alias)newest=Math.max(newest,date(event.at));
    });
    if(row.type==='movie'&&row.piWatched===false||explicit===false)return {watched:false,at:0};
    var movie=row.type==='movie'&&row.piWatched===true;
    return {watched:movie||explicit===true||newest>0,
      at:Math.max(newest,movie?date(row.piWatchedAt):0)};
  }
  function watchedMap(row,ids,legacy){
    var result=Object.assign({},legacy);
    var explicit=row&&row.piEpisodes||{}, aliases=Object.create(null);
    if(row&&/^tt[0-9]+$/.test(row._id)&&row.piTMDB){
      ids.forEach(function(id){
        if(id.indexOf(row._id+':')===0)aliases['tmdb:tv:'+row.piTMDB+id.slice(row._id.length)]=id;
      });
    }
    (row&&row.piHistory||[]).forEach(function(event){
      var id=aliases[event.video]||event.video;
      if(date(event.at)&&ids.indexOf(id)>=0)result[id]=true;
    });
    Object.keys(aliases).forEach(function(alias){
      var id=aliases[alias];
      if(explicit[id]===undefined&&explicit[alias]!==undefined){
        if(explicit[alias])result[id]=true;
        else delete result[id];
      }
    });
    ids.forEach(function(id){
      if(explicit[id]===true)result[id]=true;
      if(explicit[id]===false)delete result[id];
    });
    return result;
  }
  function historyEpisodes(row){
    var root=row._id, dates=Object.create(null);
    var alias=row.piTMDB?'tmdb:tv:'+row.piTMDB:null;
    function canonical(video){
      if(typeof video!=='string'||!/:\d+:\d+$/.test(video))return null;
      if(video.indexOf(root+':')===0)return video;
      if(alias&&video.indexOf(alias+':')===0)return root+video.slice(alias.length);
      return null;
    }
    Object.keys(row.piEpisodes||{}).forEach(function(video){
      var id=canonical(video);
      if(id&&row.piEpisodes[video]===true)dates[id]='';
    });
    (row.piHistory||[]).forEach(function(event){
      var id=canonical(event.video);
      if(id&&date(event.at)>date(dates[id]))dates[id]=event.at;
    });
    var ids=Object.keys(dates), watched=watchedMap(row,ids,{});
    return ids.filter(function(id){return watched[id];}).map(function(id){
      var parts=id.split(':');
      return {id:id,season:Number(parts[parts.length-2]),episode:Number(parts[parts.length-1]),at:dates[id]};
    });
  }
  function nextEpisode(ids,video,watched){
    var index=ids.indexOf(video);
    if(index<0)return null;
    return ids.slice(index+1).find(function(id){return !watched[id];})||null;
  }
  function unfinished(row){
    var state=row.state||{}, video=state.video_id||row._id;
    if(!state.timeOffset)return false;
    var done=evidence(row,video), event=row.piPlayback;
    if(!done.watched)return true;
    return !!(done.at&&event&&event.video===video&&event.started>done.at&&event.replay);
  }
  function reconcile(local,remote,merged){
    if(!local||!remote||!merged)return merged;
    var a=local.piPlayback,b=remote.piPlayback;
    if(a&&b&&a.session===b.session&&a.video===b.video&&a.sequence!==b.sequence){
      var latest=a.sequence>b.sequence?local:remote;
      merged.state=Object.assign({},merged.state,{
        video_id:latest.state.video_id,timeOffset:latest.state.timeOffset,
        duration:latest.state.duration,timeWatched:latest.state.timeWatched
      });
      merged.piProgressAt=latest.piProgressAt;merged.piPlayback=latest.piPlayback;
    }else{
      var first=String(remote.piProgressAt||remote._mtime||'')>String(local.piProgressAt||local._mtime||'')?remote:local;
      merged.piPlayback=first.piPlayback;
    }
    if(merged.state&&merged.state.timeOffset>0&&!unfinished(merged)){
      merged.state.timeOffset=0;merged.state.duration=0;
    }
    return merged;
  }
  function observe(rec,time,now){
    if(!rec||!isFinite(time)||time<0)return;
    var sample=rec.pixaSample, elapsed=sample?(now-sample.now)/1000:0;
    var advanced=sample?time-sample.time:0;
    var continuous=elapsed>0&&elapsed<18&&advanced>0&&advanced<=Math.max(1.5,elapsed*3);
    rec.pixaContinuous=continuous?(rec.pixaContinuous||0)+advanced:0;
    rec.pixaSample={time:time,now:now};
  }
  function credits(rec,time,duration,marker){
    if(!rec||rec.awaitResume||!isFinite(time)||!isFinite(duration)||duration<=0)return false;
    if(marker>0)return time>=marker&&(rec.pixaContinuous||0)>=2;
    return duration>=300&&time/duration>=.95&&(rec.pixaContinuous||0)>=8;
  }
  return {historyEpisodes:historyEpisodes,watchedMap:watchedMap,nextEpisode:nextEpisode,evidence:evidence,unfinished:unfinished,reconcile:reconcile,observe:observe,credits:credits};
})();
if(typeof module==='object'&&module.exports)module.exports=pixaProgress;
