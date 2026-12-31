function pixaMP4First(){
  try {
    var saved=JSON.parse(localStorage.getItem('lite66:pixaMP4First')||'null');
    if(typeof saved==='boolean')return saved;
  } catch(ignore) {}
  return ('__PIXA_PLATFORM__'==='ipad'||'__PIXA_PLATFORM__'==='iphone');
}
function pixaSourceTier(source,platform){
  var heights=(platform||'__PIXA_PLATFORM__')==='mac'?[2160,1080]:[1080,720];
  var height=heights.indexOf(source.height);
  if(['mp4','mkv'].indexOf(source.format)<0)return -1;
  if(height<0&&source.height)return -1;
  var group=heights.length+1;
  return (height<0?heights.length:height)+(source.format==='mp4'?0:group);
}
var pixaSourceStatus;
function pixaShowSourceDecision(available,attemptCount,saver){
  if(!pixaSourceStatus)return;
  var candidates=available.filter(function(source){return source.format==='mp4';}).length;
  var next=available[0];
  var summary=next?(next.format||'unknown').toUpperCase()+(next.height?' '+next.height+'p':''):'No eligible source';
  pixaSourceStatus.textContent='Last Smart Auto attempt '+(attemptCount+1)+' · '+summary+
    ' · '+candidates+' eligible MP4 · MP4 preference '+(pixaMP4First()?'on':'off')+
    ' · Battery Saver '+(saver?'on':'off');
}
var pixaMP4Setting=piSettingsCard('Automatic Source Selection');
pixaCheck(pixaMP4Setting,'Prefer MP4, then try MKV',pixaMP4First(),function(on){
  putPref('pixaMP4First',on);
});

if(('__PIXA_PLATFORM__'==='ipad'||'__PIXA_PLATFORM__'==='iphone'))pixaSourceStatus=node('p','Start playback with Smart Auto to see its latest source choice.',pixaMP4Setting);
