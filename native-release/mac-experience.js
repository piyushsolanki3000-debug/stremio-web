(function(){
  var metadata=pref('piMacTasteMetadata',{})||{}, index=null, source=null, policyKey='', revision=0, previousRevision=-1;
  var pending=Object.create(null), attempted=Object.create(null), active=0, refresh=0, nextBatch=0, lastHomeRefresh=0;
  function eligible(row,record,policy){
    return !policy.excluded[row._id]&&pixaDiscovery.eligible(row.piOriginalLanguage||record.language||pixaLanguageCache()[row._id],
      policy.languages,policy.unknown);
  }
  function profile(){
    var policy=pixaPolicy(), key=JSON.stringify(policy);
    if(source!==libraryItems||key!==policyKey||revision!==previousRevision){
      index=pixaMacTaste.profile(libraryItems,metadata,function(row,record){return eligible(row,record,policy);},policy,Date.now());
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
        return (row.type==='series'||row.type==='movie')&&!pending[row._id]&&now-(attempted[row._id]||0)>60000&&
          (!metadata[row._id]||now-metadata[row._id].at>30*86400000)&&
          (pixaMacTaste.watched(row)||row.piLiked||!row.removed&&!row.temp||row.state&&row.state.timeOffset>0);
      });
      while(queue.length&&active<2)lookup(queue.shift());
    }
  };
  function lookup(row){
    pending[row._id]=true;attempted[row._id]=Date.now();active++;
    var kind=piKind(row), known=row.piTMDB||piTMDBID(row);
    function finish(error,data){
      delete pending[row._id];active--;
      clearTimeout(nextBatch);nextBatch=setTimeout(pixaExperience.enrich,4000);
      if(error||!data||!data.id)return;
      var year=Number(String(data.release_date||data.first_air_date||'').slice(0,4)), traits=[];
      if(year)traits.push('decade:'+Math.floor(year/10)*10);
      (data.origin_country||[]).forEach(function(country){traits.push('country:'+country);});
      ['networks','production_companies','created_by'].forEach(function(key){
        (data[key]||[]).forEach(function(item){traits.push(key+':'+item.id);});
      });
      var credits=data.credits||{}, keywords=data.keywords||{}, providers=data['watch/providers'], names={};
      (credits.cast||[]).slice(0,8).forEach(function(item){traits.push('actor:'+item.id);names['actor:'+item.id]=item.name;});
      (credits.crew||[]).filter(function(item){return item.job==='Director';}).forEach(function(item){traits.push('director:'+item.id);names['director:'+item.id]=item.name;});
      (keywords.keywords||keywords.results||[]).slice(0,8).forEach(function(item){traits.push('keyword:'+item.id);});
      var regional=providers&&providers.results&&providers.results[pixaRegion()];
      (regional&&regional.flatrate||[]).forEach(function(item){traits.push('provider:'+item.provider_id);});
      if(data.belongs_to_collection)traits.push('collection:'+data.belongs_to_collection.id);
      metadata[row._id]={id:data.id,at:Date.now(),language:data.original_language,genres:(data.genres||[]).map(function(item){return item.name;}),
        traits:traits,names:names,collection:data.belongs_to_collection};
      revision++;
      clearTimeout(refresh);refresh=setTimeout(function(){
        var ids=Object.keys(metadata);
        if(ids.length>5000)ids.sort(function(a,b){return metadata[b].at-metadata[a].at;}).slice(5000).forEach(function(id){delete metadata[id];});
        putPref('piMacTasteMetadata',metadata);
        if(!el('homePanel').hidden&&!window.scrollY&&Date.now()-lastHomeRefresh>30000){lastHomeRefresh=Date.now();buildHome();}
      },1000);
    }
    function details(id){
      tmdb(kind+'/'+id+'?append_to_response=credits,keywords,watch/providers',finish);
    }
    if(known){details(known);return;}
    tmdbFind({id:row._id,type:row.type},function(error,match){
      if(error||!match||!match.id){finish(error);return;}
      details(match.id);
    });
  }
})();

(function(){
  var input=el('homeSearch'), output=el('homeSearchResults'), serial=0;
  el('liteSearchSegments').hidden=true;
  el('searchTrending').hidden=true;
  input.placeholder='Search movies, TV shows, people and tags';
  runHomeSearch=function(){
    piMacCancelSearch();
    var query=input.value.trim(), run=++serial;
    drawGlobalRecent();output.textContent='';
    el('homeSearchStatus').textContent='';
    el('homeSearchClose').style.visibility=query?'visible':'hidden';
    if(!tmdbKey()){el('homeSearchStatus').textContent='Add your TMDB API key in Settings';return;}
    if(query&&query.length<2){el('homeSearchStatus').textContent='Type at least two characters';return;}
    var recorded=false;
    [['movie','Movies'],['tv','TV Shows'],['person','People']].forEach(function(entry){
      var kind=entry[0], shelf=node('div','',output), rail, page=1, pending=false, ended=false, retrying=false, seen=new Set();
      shelf.className='homeShelf';node('h2',entry[1],shelf);
      rail=node('div','',shelf);rail.className='shelfRow pixaSearchRail';rail.tabIndex=0;rail.setAttribute('aria-label',entry[1]+' results');
      var status=node('p','',shelf);status.setAttribute('role','status');
      var path=query?'search/'+kind+'?include_adult=false&query='+encodeURIComponent(query):'trending/'+kind+'/week';
      function load(){
        if(pending||ended||run!==serial||input.value.trim()!==query||!rail.isConnected)return;
        pending=true;retrying=false;status.textContent='Searching…';
        piMacRequestSearch(path,page,function(error,data){
          if(run!==serial||input.value.trim()!==query||!rail.isConnected)return;
          pending=false;
          if(error){
            retrying=true;status.textContent=error.message+' ';
            piButton(status,'Retry',load);
            return;
          }
          data.results.forEach(function(title){
            if(!title.id||title.adult||title.media_type&&title.media_type!==kind||seen.has(title.id))return;
            seen.add(title.id);
            if(kind==='person'){
              var person=piButton(rail,'',function(){
                actorProfile({name:title.name,tmdbId:title.id,image:{medium:tmdbImage(title.profile_path,'w185')}},el('homeSearchPanel'));
              });
              piSearchPoster(person,title,kind);
            }else piCard(rail,piTitle(title,kind));
          });
          if(query&&!recorded&&seen.size){recorded=true;rememberGlobal(query);}
          ended=page>=Math.min(Number(data.total_pages)||1,500);page++;
          status.textContent=seen.size?'':ended?'No matches':'Scroll for more results';
          if(!ended&&rail.scrollWidth<=rail.clientWidth)setTimeout(load,0);
        });
      }
      rail.addEventListener('scroll',function(){
        if(!retrying&&rail.scrollWidth-rail.scrollLeft-rail.clientWidth<170)load();
      },{passive:true});
      load();
    });
    var tags=node('section','',output);tags.className='homeShelf';tags.id='pixaGlobalTags';
    node('h2','Tags',tags);
    if(!query)node('h3','Trending Tags',tags);
    var rail=pixaTags.rail(tags,'Tag results'), status=node('p','',tags);
    status.setAttribute('role','status');
    function display(error,rows){
      if(run!==serial||input.value.trim()!==query||!tags.isConnected)return;
      status.textContent=error?error.message:rows.length?'':query?'No matching tags':'Trending tags unavailable';
      pixaTags.chips(rail,rows,function(tag){
        if(query)rememberGlobal(query);
        pixaOpenTag(tag);
      });
    }
    if(query)pixaTags.search(query,display);
    else pixaTags.trending(pixaTags.globalPaths(['movie','tv']),function(rows){display(null,rows);});
  };
  input.oninput=function(){
    piMacCancelSearch();serial++;
    homeSearchTimer=setTimeout(runHomeSearch,300);
  };
  input.onkeydown=function(event){
    if(event.key==='Enter'){event.preventDefault();runHomeSearch();}
    if(event.key==='Escape')el('homeNav').click();
  };
})();
