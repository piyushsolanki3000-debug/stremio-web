/* Pure reconciliation policy. The client supplies the verified title metadata and existing bitmap. */
function pixaEpisodePlan(row, videos, watched, protectedIds, today) {
  if(row.type!=='series'||!/^tt[0-9]+$/.test(row._id))return [];
  var valid=Object.create(null), positions=Object.create(null), anchors=[];
  function regular(video){
    var date=video&&video.released;
    var parsed=typeof date==='string'?Date.parse(date+'T00:00:00Z'):NaN;
    return isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===date&&video&&Number.isInteger(video.season)&&Number.isInteger(video.episode)&&video.season>0&&video.episode>0&&
      video.id===row._id+':'+video.season+':'+video.episode&&
      /^\d{4}-\d\d-\d\d$/.test(video.released||'')&&video.released<=today;
  }
  videos.filter(regular).sort(function(a,b){return a.season-b.season||a.episode-b.episode;}).forEach(function(video,index){
    valid[video.id]=video;positions[video.id]=index;
  });
  var state=row.state||{}, explicit=row.piEpisodes||{};
  function anchor(id,complete){
    if(valid[id]&&explicit[id]!==false&&protectedIds.indexOf(id)<0)anchors.push(positions[id]+(complete?1:0));
  }
  var active=state.timeOffset>1000&&state.duration>state.timeOffset;
  if(active)anchor(state.video_id,false);
  (row.piHistory||[]).forEach(function(event){
    if(event&&/^\d{4}-\d\d-\d\d/.test(event.at||'')&&event.at.slice(0,10)<=today&&
       valid[event.video]&&event.at.slice(0,10)>=valid[event.video].released)anchor(event.video,true);
  });
  if(!anchors.length)return [];
  var cutoff=Math.max.apply(null,anchors);
  return Object.keys(valid).filter(function(id){
    return positions[id]<cutoff&&(!active||id!==state.video_id)&&!watched[id]&&explicit[id]!==false&&
      protectedIds.indexOf(id)<0;
  });
}
if(typeof module==='object'&&module.exports)module.exports=pixaEpisodePlan;
