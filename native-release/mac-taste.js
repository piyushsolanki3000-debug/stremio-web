var pixaMacTaste=(function(){
  var day=86400000;
  function kind(row){return row.type==='series'?'tv':'movie';}
  function identity(row,metadata){
    var id=row._id||row.id||'', type=kind(row);
    var match=new RegExp('^tmdb:'+type+':(\\d+)$').exec(id);
    var canonical=row.piTMDB||(metadata&&metadata.id)||(match&&match[1]);
    return type+':'+(canonical?'tmdb:'+canonical:id);
  }
  function watched(row){
    return row.piWatched!==false&&(row.piWatched||row.state&&(row.state.timesWatched>0||row.state.flaggedWatched>0))||
      !!(row.piHistory||[]).length||Object.keys(row.piEpisodes||{}).some(function(id){return row.piEpisodes[id]&&!((row.piInferredEpisodes||{})[id]);});
  }
  function hash(value){
    return Array.from(value).reduce(function(out,c){return Math.imul(out^c.charCodeAt(0),16777619)>>>0;},2166136261);
  }
  function profile(rows,metadata,eligible,policy,now){
    var records=new Map(), features=new Map();
    rows.forEach(function(row){
      if(row.type!=='movie'&&row.type!=='series')return;
      var entry=metadata[row._id]||{}, key=identity(row,entry);
      if(!eligible(row,entry))return;
      var state=row.state||{};
      var liked=row.piPreference==='liked'||!row.piPreference&&row.piLiked;
      var saved=!row.removed&&!row.temp;
      var didWatch=watched(row);
      var timestamp=(row.piHistory||[]).reduce(function(latest,event){return Math.max(latest,Date.parse(event.at)||0);},
        Math.max(Date.parse(state.lastWatched)||0,Date.parse(row.piWatchedAt)||0));
      var baseline=Date.parse(policy.baseline)||0;
      var recent=timestamp?Math.max(0,1-(now-timestamp)/(365*day)):0;
      var weight=(policy.useHistory!==false&&didWatch&&(!baseline||timestamp>baseline)?3+recent*1.5:0)+
        (policy.useLikes!==false&&liked&&(!baseline||Date.parse(row.piPreferenceAt||row.piLikedAt)>baseline)?5:0)+
        (policy.useLibrary!==false&&saved&&(!baseline||Date.parse(row.piMembershipAt||row._ctime)>baseline)?2:0)+
        (policy.useProgress!==false&&state.timeOffset>0&&(!baseline||Date.parse(row.piProgressAt)>baseline)?1:0);
      if(row.piPreference==='disliked')weight=-3;
      if(!weight)return;
      var genres=(row.piGenres||[]).concat(entry.genres||[]);
      var traits=Array.from(new Set(genres.map(function(name){return 'genre:'+name.toLowerCase();}).concat(entry.traits||[])));
      var previous=records.get(key);
      if(!previous||Math.abs(weight)>Math.abs(previous.weight)){
        records.set(key,{row:row,kind:kind(row),metadata:entry,weight:weight,traits:traits,id:key,
          signal:liked&&policy.useLikes!==false?'liked':didWatch&&policy.useHistory!==false?'watched':saved&&policy.useLibrary!==false?'saved':null});
      }
    });
    records.forEach(function(entry){
      entry.traits.forEach(function(trait){features.set(trait,(features.get(trait)||0)+entry.weight/Math.sqrt(entry.traits.length));});
    });
    return {records:Array.from(records.values()),features:features};
  }
  function seeds(index,kinds,now,limit){
    var date=Math.floor(now/day), candidates=index.records.filter(function(entry){
      return entry.weight>0&&entry.signal&&entry.row.name&&kinds.indexOf(entry.kind)>=0;
    });
    candidates.sort(function(a,b){
      return (b.weight+hash(date+b.id)%900/100)-(a.weight+hash(date+a.id)%900/100);
    });
    var selected=[], groups=new Set();
    candidates.forEach(function(entry){
      var group=entry.kind+':'+entry.signal;
      if(!groups.has(group)&&selected.length<limit){selected.push(entry);groups.add(group);}
    });
    candidates.forEach(function(entry){if(selected.length<limit&&selected.indexOf(entry)<0)selected.push(entry);});
    return selected;
  }
  function rank(titles,index){
    return titles.map(function(title,order){
      var traits=(title.genres||[]).map(function(genre){return 'genre:'+genre.toLowerCase();});
      if(title.piDate)traits.push('decade:'+Math.floor(Number(title.piDate.slice(0,4))/10)*10);
      traits=traits.concat((title.piOrigins||[]).map(function(country){return 'country:'+country;}));
      var score=traits.reduce(function(sum,trait){
        var value=index.features.get(trait)||0;
        return sum+Math.sign(value)*Math.log1p(Math.abs(value));
      },0)/Math.sqrt(traits.length||1);
      return {title:title,score:score,order:order};
    }).sort(function(a,b){return b.score-a.score||a.order-b.order;}).map(function(item){return item.title;});
  }
  return {identity:identity,watched:watched,profile:profile,seeds:seeds,rank:rank,hash:hash};
})();
if(typeof module==='object'&&module.exports)module.exports=pixaMacTaste;
