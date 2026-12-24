// Pure catalogue rules. Dates are injected so rotation is reproducible in tests.
var pixaIntelligent = (function(){
  var dayMs=86400000;
  function hash(value){
    var result=2166136261;
    for(var i=0;i<value.length;i++){
      result^=value.charCodeAt(i);
      result+=(result<<1)+(result<<4)+(result<<7)+(result<<8)+(result<<24);
    }
    return result>>>0;
  }
  var registry=[
    ['Science Fiction Movies','movie','with_genres=878'],
    ['British Comedies','movie','with_genres=35&with_origin_country=GB'],
    ['Critically Acclaimed Dramas','movie','with_genres=18&vote_average.gte=7.5&vote_count.gte=200'],
    ['Psychological Thrillers','movie','with_genres=53&with_keywords=12565'],
    ['Family Movie Night','movie','with_genres=10751'],
    ['Movies Under 90 Minutes','movie','with_runtime.lte=89',true],
    ['Animated Adventures','movie','with_genres=16,12'],
    ['Romantic Comedies','movie','with_genres=35,10749'],
    ['Crime Dramas','tv','with_genres=80,18'],
    ['Australian Dramas','tv','with_origin_country=AU&with_genres=18'],
    ['British Dramas','tv','with_origin_country=GB&with_genres=18'],
    ['Science Fiction and Fantasy','tv','with_genres=10765'],
    ['Reality TV','tv','with_genres=10764'],
    ['Talk Shows','tv','with_genres=10767'],
    ['Documentaries','tv','with_genres=99'],
    ['Critically Acclaimed TV Shows','tv','vote_average.gte=7.5&vote_count.gte=200']
  ];
  function rotation(kind,now,surface,count){
    var day=Math.floor(now/dayMs), week=Math.floor(day/7);
    var pool=registry.filter(function(rule){return rule[1]===kind;}).sort(function(a,b){
      return hash(surface+week+a[0])-hash(surface+week+b[0]);
    });
    var stable=Math.max(0,count-Math.max(1,Math.round(count*.25)));
    return pool.slice(0,stable).concat(pool.slice(stable).slice(day% (pool.length-stable))
      .concat(pool.slice(stable,stable+day%(pool.length-stable))).slice(0,count-stable)).map(function(rule){
      return {name:rule[0],kind:kind,filter:'&'+rule[2],runtime:rule[3],recommend:true};
    });
  }
  function picks(movies,shows,now){
    var day=Math.floor(now/dayMs), chosen=[], seen=Object.create(null);
    function order(rows,kind){
      return rows.slice(0,14).map(function(row,index){
        return {row:row,score:index*3+(hash(day+kind+row.id)%17)};
      }).sort(function(a,b){return a.score-b.score;}).map(function(item){return item.row;});
    }
    function take(rows,limit){
      var added=0;
      while(rows.length&&added<limit){
        var row=rows.shift();
        if(!seen[row.id]){seen[row.id]=true;chosen.push(row);added++;}
      }
    }
    movies=order(movies,'movie');shows=order(shows,'tv');
    take(movies,5);take(shows,5);take(movies,10-chosen.length);take(shows,10-chosen.length);
    return chosen;
  }
  function artwork(rows,day,key,used){
    var candidates=rows.filter(function(row){return /^\/[\w.-]+$/.test(row.backdrop_path||'');});
    if(!candidates.length)return null;
    candidates.sort(function(a,b){return hash(key+':'+a.id)-hash(key+':'+b.id);});
    var start=((day+candidates.length)%candidates.length);
    var ordered=candidates.slice(start).concat(candidates.slice(0,start));
    return ordered.filter(function(row){return !used[row.backdrop_path];})[0]||ordered[0];
  }
  return {rotation:rotation,picks:picks,artwork:artwork,dayMs:dayMs};
})();
if(typeof module==='object'&&module.exports)module.exports=pixaIntelligent;
