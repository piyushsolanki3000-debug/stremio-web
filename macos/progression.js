// Desktop playback progression uses the existing native media record and source ranking.
function macNativeProgression(rec, intent) {
  var state=rec&&rec.native;
  if(!state||rec!==playingRecord||rec.offline||state.phase==='failed'||rec.macAdvancing)return;
  if(intent==='ended'){
    if(rec.macEnded)return;
    rec.macEnded=true;
    state.phase='closed';
  }
  if(intent==='cancel'){
    rec.macWatchCancelled=true;
    nativeUIKitStopMenu();
    nativeUIKitPost({dismissMenu:true});
    return;
  }
  var next=nextVideos[rec.video];
  var ctx=liteEpisodeContext;
  var episode=next&&ctx&&ctx.item===rec.item&&Array.isArray(ctx.videos)?
    ctx.videos.find(function(ep){return ep&&ep.id===next.resumeVideo}):null;
  function complete(done){
    if(!rec.macComplete){
      rec.macComplete=true;
      try{localStorage.removeItem('liteProgress:'+rec.item+':'+rec.video)}catch(error){}
      if(el('autoSync').checked&&auth&&rec.account===auth){finishCloud(rec,done);return}
    }
    if(done)done();
  }
  function playNext(){
    if(!next||rec!==playingRecord||rec.macAdvancing)return;
    rec.macAdvancing=true;
    nativeUIKitStopMenu();
    nativeUIKitPost({dismissMenu:true});
    complete(function(){
      if(playingRecord!==rec)return;
      rec.awaitResume=true;
      if(ctx&&ctx.item===rec.item)ctx.play(next.resumeVideo,true);
      else detail(Object.assign({},next,{resumeRequested:true}));
    });
  }
  function returnToTitle(){
    if(rec!==playingRecord)return;
    nativeUIKitStopMenu();
    nativeUIKitPost({dismissMenu:true});
    el('liteClose').click();
  }
  if(intent==='play-next'||(intent==='skip-credits'&&next&&el('autoNext').checked)){playNext();return}
  if(intent==='skip-credits'&&!next){complete(returnToTitle);return}
  if(intent==='credits'&&rec.macWatchCancelled)return;
  if(intent==='credits'&&rec.macWatchShown)return;
  if(!next&&intent!=='ended')return;
  rec.macWatchShown=true;
  complete();
  nativeUIKitStopMenu();
  nativeUIKitMenuType='mac-watch-next';
  nativeUIKitMenuSerial=0;
  var rows=[];
  var title=next?'Watch Next':rec.mediaType==='series'?'Series complete':'Playback complete';
  var play;
  if(next){
    var label=episode?displayTitle(episode.title||episode.name,'Next episode'):'Next episode';
    var sequence=episode?'S'+(episode.season==null?'?':episode.season)+' · E'+(episode.episode==null?'?':episode.episode):'';
    var art=episode?liteEpisodeArtworkCandidates(episode,ctx.meta,rec.titleMeta||{}):[];
    play=nativeUIKitRow(rows,label,playNext,sequence,art);
    nativeUIKitRow(rows,'Play Next',playNext);
  }
  nativeUIKitRow(rows,rec.macEnded?'Back to title':'Cancel',rec.macEnded?returnToTitle:function(){macNativeProgression(rec,'cancel')});
  var auto=next&&el('autoNext').checked&&!rec.macWatchCancelled&&intent!=='skip-credits';
  nativeUIKitSendMenu({title:title,page:'mac-watch-next',rows:rows,
    countdown:auto?8:0,countdownAction:play?play.id:''});
}
