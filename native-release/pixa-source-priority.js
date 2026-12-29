function pixaMP4First(){
  return pref('pixaMP4First',false)===true;
}
function pixaSourceTier(source,platform){
  var heights=(platform||'__PIXA_PLATFORM__')==='mac'?[2160,1080]:[1080,720];
  var height=heights.indexOf(source.height);
  if(['mp4','mkv'].indexOf(source.format)<0)return -1;
  if(height<0)return !source.height?heights.length*2+(source.format==='mkv'?1:0):-1;
  return height+(source.format==='mp4'?0:heights.length);
}
var pixaMP4Setting=piSettingsCard('Automatic Source Selection');
pixaCheck(pixaMP4Setting,'Prefer MP4, then try MKV',pixaMP4First(),function(on){
  putPref('pixaMP4First',on);
});
