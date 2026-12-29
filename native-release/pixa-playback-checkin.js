// Measure advancing playback rather than wall time spent with the player open.
function pixaPlaybackSeconds(previous,next){
  if(!previous||previous.token!==next.token||previous.sequence!==next.sequence)return 0;
  var elapsed=(next.at-previous.at)/1000, advanced=next.position-previous.position;
  return elapsed>0&&elapsed<=8&&advanced>0&&advanced<=elapsed*2+0.25?Math.min(elapsed,advanced):0;
}

(function(){
  var interval=60*60, timeout=60, activeSeconds=0, sample=null, prompt=null;
  var card=piSettingsCard('Playback Check-In');
  pixaCheck(card,'Ask if I’m still watching after an hour',enabled,function(on){
    putPref('pixaPlaybackCheckIn',on);
    reset(true);
  });
  function enabled(){return pref('pixaPlaybackCheckIn',false)===true;}
  function reset(dismiss){
    sample=null;
    activeSeconds=0;
    if(!prompt)return;
    clearTimeout(prompt.timer);
    clearInterval(prompt.countdown);
    prompt=null;
    if(dismiss&&nativeUIKitMenuType==='pixaPlaybackCheckIn'){nativeUIKitStopMenu();nativeUIKitPost({dismissMenu:true});}
  }
  function check(record){
    var state=record.native, token=state.token, choices=[];
    nativeUIKitStopMenu();
    nativeUIKitRow(choices,'Yes, keep watching',function(){reset(true);});
    nativeUIKitMenuType='pixaPlaybackCheckIn';
    var deadline=Date.now()+timeout*1000;
    function showCountdown(){
      if(nativeUIKitMenuType!=='pixaPlaybackCheckIn')return;
      choices[0].detail='Playback closes in '+Math.max(0,Math.ceil((deadline-Date.now())/1000))+' seconds';
      nativeUIKitSendMenu({title:'Still watching?',page:'pixaPlaybackCheckIn',rows:choices});
    }
    showCountdown();
    prompt={timer:setTimeout(function(){
      reset(true);
      if(playingRecord!==record||!record.native||record.native.token!==token||
         record.native.phase!=='ready'||el('player').hidden)return;
      record.pixaCheckInExpired=true;
      el('liteClose').click();
    },timeout*1000),countdown:setInterval(showCountdown,1000)};
  }
  var previous=window.liteNativePlayback;
  window.liteNativePlayback=function(token,event,time,duration,sequence){
    previous.apply(this,arguments);
    var record=playingRecord, state=record&&record.native;
    if(event==='closed'){
      if(!record||!record.skipToNext)reset(false);
      return;
    }
    if(event==='ended'||event==='failed'){
      sample=null;
      if(prompt)reset(false);
      return;
    }
    if(!enabled()||!nativeUIKitOnline||event!=='progress'||!state||state.token!==token||
       state.phase!=='ready'||state.seekPending||state.paused||document.hidden||
       el('player').hidden||state.time!==time||!isFinite(time)){
      sample=null;
      return;
    }
    var next={token:token,sequence:sequence,at:performance.now(),position:time};
    if(!prompt)activeSeconds+=pixaPlaybackSeconds(sample,next);
    sample=next;
    if(activeSeconds>=interval&&!prompt)check(record);
  };
  document.addEventListener('visibilitychange',function(){sample=null;});
})();
