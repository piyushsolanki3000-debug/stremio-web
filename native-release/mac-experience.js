(function(){
  var metadata=pref('piMacTasteMetadata',{})||{}, index=null, source=null, policyKey='', revision=0, previousRevision=-1;
  var pending=Object.create(null), active=0, refresh=0;
  function eligible(row,record){
    var policy=pixaPolicy();
    return !policy.excluded[row._id]&&pixaDiscovery.eligible(row.piOriginalLanguage||record.language||pixaLanguageCache()[row._id],
      policy.languages,policy.unknown);
  }
  function profile(){
    var policy=pixaPolicy(), key=JSON.stringify(policy);
    if(source!==libraryItems||key!==policyKey||revision!==previousRevision){
      index=pixaMacTaste.profile(libraryItems,metadata,eligible,policy,Date.now());
      source=libraryItems;policyKey=key;previousRevision=revision;
    }
    return index;
  }
  window.pixaExperience={
    profile:profile,
    rank:function(titles){return pixaMacTaste.rank(piRank(titles,[]),profile());},
    metadata:function(row){return metadata[row._id]||{};},
    revision:function(){return revision;},
    enrich:function(){
      if(!tmdbKey()||liteNativeIsolating()||el('homePanel').hidden)return;
      var now=Date.now(), queue=libraryItems.filter(function(row){
        return (row.type==='series'||row.type==='movie')&&!pending[row._id]&&
          (!metadata[row._id]||now-metadata[row._id].at>30*86400000)&&
          (pixaMacTaste.watched(row)||row.piLiked||!row.removed&&!row.temp||row.state&&row.state.timeOffset>0);
      });
      while(queue.length&&active<2)lookup(queue.shift());
    }
  };
  function lookup(row){
    pending[row._id]=true;active++;
    var kind=piKind(row), known=row.piTMDB||piTMDBID(row);
    function finish(error,data){
      delete pending[row._id];active--;
      if(error||!data||!data.id)return;
      var year=Number(String(data.release_date||data.first_air_date||'').slice(0,4)), traits=[];
      if(year)traits.push('decade:'+Math.floor(year/10)*10);
      (data.origin_country||[]).forEach(function(country){traits.push('country:'+country);});
      ['networks','production_companies','created_by'].forEach(function(key){
        (data[key]||[]).forEach(function(item){traits.push(key+':'+item.id);});
      });
      if(data.belongs_to_collection)traits.push('collection:'+data.belongs_to_collection.id);
      metadata[row._id]={id:data.id,at:Date.now(),language:data.original_language,genres:(data.genres||[]).map(function(item){return item.name;}),
        traits:traits,collection:data.belongs_to_collection};
      revision++;
      clearTimeout(refresh);refresh=setTimeout(function(){
        var ids=Object.keys(metadata);
        if(ids.length>5000)ids.sort(function(a,b){return metadata[b].at-metadata[a].at;}).slice(5000).forEach(function(id){delete metadata[id];});
        putPref('piMacTasteMetadata',metadata);
        if(!el('homePanel').hidden&&!window.scrollY)buildHome();
      },1000);
    }
    if(known){tmdb(kind+'/'+known,finish);return;}
    tmdbFind({id:row._id,type:row.type},function(error,match){
      if(error||!match||!match.id){finish(error);return;}
      tmdb(kind+'/'+match.id,finish);
    });
  }
})();
