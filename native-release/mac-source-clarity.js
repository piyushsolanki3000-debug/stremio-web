function pixaMacClarityEnabled(){
  return pixaMP4First()&&pref('pixaMacPreferClarity',false)===true;
}
function pixaMacVideoEvidence(stream){
  var hints=stream.behaviorHints||{};
  var label=[hints.filename,stream.filename,stream.title,stream.description].join(' ');
  var codecLabel=String(hints.videoCodec||stream.videoCodec||label);
  var codecs=[
    ['avc',/\b(?:h[. _-]?264|x264|avc1?|avc)\b/i],
    ['hevc',/\b(?:h[. _-]?265|x265|hevc|hvc1|hev1)\b/i],
    ['av1',/\b(?:av1|av01)\b/i]
  ];
  var matches=codecs.filter(function(codec){return codec[1].test(codecLabel);});
  var origin=/\b(?:remux|web[ ._-]?dl|web[ ._-]?rip|blu[ ._-]?ray|bdrip|hdtv)\b/i.exec(label);
  var edition=label.match(/\b(?:extended|theatrical|remastered|director[’']?s[ ._-]?cut)\b/i);
  var bitrate=Number(hints.videoBitrate||stream.videoBitrate);
  return {
    codec:matches.length===1?matches[0][0]:'',
    origin:origin?origin[0].toLowerCase().replace(/[^a-z]/g,''):'',
    edition:edition?edition[0].toLowerCase().replace(/[^a-z]/g,''):'',
    bitrate:isFinite(bitrate)&&bitrate>=100000&&bitrate<=200000000?bitrate:0
  };
}
function pixaMacPreferComparableEncode(available){
  var first=available[0], evidence=first&&first.videoEvidence;
  if(!evidence||!evidence.codec||!evidence.origin||!evidence.bitrate)return;
  var best=0;
  available.forEach(function(candidate,index){
    var other=candidate.videoEvidence;
    if(candidate.format===first.format&&candidate.height===first.height&&other&&
       other.codec===evidence.codec&&other.origin===evidence.origin&&other.edition===evidence.edition&&
       other.bitrate>available[best].videoEvidence.bitrate)best=index;
  });
  if(best)available.unshift(available.splice(best,1)[0]);
}
pixaCheck(pixaMP4Setting,'Prefer better video clarity in MP4-first Smart Auto (experimental)',
  pref('pixaMacPreferClarity',false)===true,function(on){putPref('pixaMacPreferClarity',on);});
node('p','Compares reported video bitrate for similar releases. When the metadata is missing, Smart Auto uses its usual ranking.',pixaMP4Setting);
