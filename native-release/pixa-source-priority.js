function pixaMP4First(){
  return pref('pixaMP4First',false)===true;
}
function pixaSourceTier(source,platform){
  var heights=(platform||'__PIXA_PLATFORM__')==='mac'?[2160,1080]:[1080,720];
  var height=heights.indexOf(source.height);
  if(['mp4','mkv'].indexOf(source.format)<0)return -1;
  if(height<0&&source.height)return -1;
  var group=heights.length+1;
  return (height<0?heights.length:height)+(source.format==='mp4'?0:group);
}
var pixaMP4Setting=piSettingsCard('Automatic Source Selection');
pixaCheck(pixaMP4Setting,'Prefer MP4, then try MKV',pixaMP4First(),function(on){
  putPref('pixaMP4First',on);
});
