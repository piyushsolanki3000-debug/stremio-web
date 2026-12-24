// Collection definitions carry stable IDs. Their ordering never changes the selection.
var piDynamicDefinitions=[], piTrendingDefinitions=[], piCollectionCache={};
var piCollectionPending=Object.create(null);
try{piCollectionCache=JSON.parse(localStorage.getItem('piCollectionPagesV1')||'{}');}catch(error){}
function piCollectionFetch(path,done){
  var entry=piCollectionCache[path], now=Date.now();
  if(entry&&now-entry.at<86400000){done(null,entry.value);return;}
  var requestKey=tmdbKey()+'|'+path, existing=piCollectionPending[requestKey];
  if(existing){existing.push(done);return;}
  piCollectionPending[requestKey]=[done];
  if(entry&&tmdbKey())delete tmCache[requestKey];
  tmdb(path,function(error,value){
    var callbacks=piCollectionPending[requestKey];
    delete piCollectionPending[requestKey];
    if(error){callbacks.forEach(function(callback){callback(entry?null:error,entry&&entry.value);});return;}
    if(value&&Array.isArray(value.results)){
      var fields=['id','title','name','poster_path','backdrop_path','vote_average','vote_count','popularity','genre_ids','origin_country','original_language','release_date','first_air_date','media_type'];
      piCollectionCache[path]={at:now,value:{total_pages:value.total_pages,results:value.results.slice(0,24).map(function(row){
        var item={};fields.forEach(function(field){if(row[field]!=null)item[field]=row[field];});return item;
      })}};
      var paths=Object.keys(piCollectionCache);
      if(paths.length>60)delete piCollectionCache[paths.sort(function(a,b){return piCollectionCache[a].at-piCollectionCache[b].at;})[0]];
      try{localStorage.setItem('piCollectionPagesV1',JSON.stringify(piCollectionCache));}catch(failure){}
    }
    callbacks.forEach(function(callback){callback(null,value);});
  });
}
function piSeasonalCollections(date){
  var m=date.getMonth()+1, d=date.getDate(), y=date.getFullYear();
  var result=[];
  function add(id,name,path){result.push({id:id,name:name,kind:'movie',path:'discover/movie?'+path});}
  if((m===12&&d>=10)||(m===1&&d<=2)){
    add('christmas','Christmas Movies','with_keywords=207317&sort_by=popularity.desc');
    add('holiday-family','Holiday Family Entertainment','with_keywords=207317&with_genres=10751&sort_by=popularity.desc');
  }
  if((m===12&&d>=26)||(m===1&&d<=10)){
    var year=m===1?y-1:y;
    add('year-best','Best of '+year,'primary_release_year='+year+'&sort_by=vote_average.desc&vote_count.gte=150');
  }
  if(m===2&&d>=7&&d<=18)add('valentine','Valentine’s Day Romance','with_genres=10749&sort_by=popularity.desc');
  if(m===10&&d>=20)add('halloween','Halloween Horror','with_genres=27&sort_by=popularity.desc');
  if(m>=6&&m<=8)add('summer','Summer Blockbusters','with_genres=12%7C28&sort_by=revenue.desc&vote_count.gte=300');
  return result;
}
function piPersonalCollections(){
  var genres=String(pixaSetting('genres',pref('piGenres',''))).toLowerCase().split(/\s*,\s*/), rows=[];
  ['movie','tv'].forEach(function(kind){
    var signals=libraryItems.filter(function(row){return row.type===(kind==='tv'?'series':'movie');});
    if(!signals.some(function(row){return pixaSeedWeight(row,pixaPolicy())>0;})&&!genres[0])return;
    var list=tmdbGenreLists[kind==='tv'?'series':'movie']||[], counts=Object.create(null);
    signals.forEach(function(row){
      var weight=pixaSeedWeight(row,pixaPolicy());
      (row.piGenres||[]).forEach(function(g){counts[g]=(counts[g]||0)+weight;});
    });
    var genre=list.filter(function(g){return (counts[g.name]||0)>0||genres.indexOf(g.name.toLowerCase())>=0;})
      .sort(function(a,b){return (counts[b.name]||0)-(counts[a.name]||0);})[0];
    rows.push({id:'personal-'+kind,name:genre?genre.name+' for You':kind==='tv'?'TV Picks for You':'Movies for You',
      kind:kind,path:'discover/'+kind+'?sort_by=vote_average.desc&vote_count.gte=120'+(genre?'&with_genres='+genre.id:''),recommend:true});
  });
  return rows;
}
function piTrendingCollections(kind,results){
  var count=Object.create(null), languages=pref('piLanguages','en').split(',');
  var usable=(results||[]).filter(function(row){return row.id&&row.poster_path&&languages.indexOf(row.original_language)>=0;});
  if(usable.length<3)return [];
  usable.forEach(function(row){(row.genre_ids||[]).forEach(function(id){count[id]=(count[id]||0)+1;});});
  var group=[{id:'trending-'+kind,name:kind==='tv'?'Trending TV This Week':'Trending Movies This Week',kind:kind,
    path:'trending/'+kind+'/week'}];
  var genres=tmdbGenreLists[kind==='tv'?'series':'movie']||[];
  var leader=genres.filter(function(genre){return count[genre.id]>=3;}).sort(function(a,b){return count[b.id]-count[a.id];})[0];
  if(leader)group.push({id:'trending-'+kind+'-'+leader.id,name:'Trending '+leader.name+(kind==='tv'?' TV':' Movies'),
    kind:kind,path:'trending/'+kind+'/week',genre:leader.id});
  return group;
}
function piRenderCollectionOptions(){
  var selected=piCollectionSelect.value;
  piCollectionSelect.textContent='';
  node('option','Choose a collection',piCollectionSelect).value='';
  piDynamicDefinitions=[];
  [['Seasonal',piSeasonalCollections(new Date())],['Trending',piTrendingDefinitions],
    ['For You',piPersonalCollections()],['Always Available',piCollectionActions]].forEach(function(group){
    if(!group[1].length)return;
    var optGroup=node('optgroup','',piCollectionSelect);optGroup.label=group[0];
    group[1].forEach(function(item){
      node('option',item.name,optGroup).value=item.id;
      piDynamicDefinitions.push(item);
    });
  });
  if(piDynamicDefinitions.some(function(item){return item.id===selected;}))piCollectionSelect.value=selected;
  else if(selected)piCollectionResults.textContent='';
}
piCollectionSelect.onchange=function(){
  var selected=piDynamicDefinitions.find(function(item){return item.id===piCollectionSelect.value;});
  piCollectionResults.textContent='';
  if(selected)piFill(piRail(piCollectionResults,selected.name),selected.kind,selected.path,selected.recommend,true,selected.genre);
};
var piTrendLast=0;
function piRefreshCollections(){
  piRenderCollectionOptions();
  if(!tmdbKey()||liteNativeIsolating()||Date.now()-piTrendLast<86400000)return;
  piTrendLast=Date.now();
  var groups={}, pending=2, failed=false;
  ['movie','tv'].forEach(function(kind){
    piCollectionFetch('trending/'+kind+'/week?page=1',function(error,data){
      if(error)failed=true;
      groups[kind]=error?[]:piTrendingCollections(kind,data.results);
      if(--pending===0){piTrendingDefinitions=groups.movie.concat(groups.tv);piRenderCollectionOptions();
        if(failed)piTrendLast=Date.now()-86400000+15*60000;}
    });
  });
}
piRenderCollectionOptions();
