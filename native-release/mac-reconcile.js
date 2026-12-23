(function(){
  var card=piSettingsCard('Reconcile Episode History');
  node('p','Review one TV series at a time. Only verified, aired regular episodes before a reliable viewing position can be inferred.',card);
  var list=node('select','',card), status=node('p','',card), preview=node('div','',card);
  list.setAttribute('aria-label','Series to reconcile');
  status.setAttribute('role','status');
  var busy=false, generation=0;
  function refresh(){
    var selected=list.value;
    list.textContent='';node('option','Choose a TV series',list).value='';
    libraryItems.filter(function(row){
      return row.type==='series'&&/^tt\d+$/.test(row._id)&&
        ((row.state||{}).timeOffset>1000||(row.piHistory||[]).length);
    }).sort(function(a,b){return a.name.localeCompare(b.name);}).forEach(function(row){
      node('option',row.name,list).value=row._id;
    });
    list.value=selected;
  }
  card.piRender=refresh;
  list.onchange=function(){generation++;preview.textContent='';status.textContent='';};
  piButton(card,'Preview Earlier Episodes',function(){
    if(busy)return;
    var id=list.value, request=++generation;
    preview.textContent='';
    if(!id){status.textContent='Choose a TV series first.';return;}
    if(!tmdbKey()){status.textContent='Configure TMDB before checking episode mappings.';return;}
    busy=true;
    status.textContent='Checking saved progress and episode metadata…';
    piNativeAsync('libraryGet',null).then(function(rows){
      var row=rows.find(function(record){return record._id===id;});
      if(!row)throw new Error('This record is unavailable.');
      return new Promise(function(resolve,reject){
        getMeta({id:id,type:'series',name:row.name},function(error,data){
          if(error||!data||!data.meta||data.meta.episodeIdentity!==id)
            reject(new Error('The episode mapping could not be verified.'));
          else resolve({row:row,videos:data.meta.videos});
        });
      });
    }).then(function(plan){
      if(request!==generation)return;
      var row=plan.row, videos=plan.videos, ids=watchIds(videos);
      var bitmap=decodeWatch(row.state.watched,ids);
      var protectedIds=historyHiddenEpisodes(row);
      var ledger=historyLedger()[id];
      // Decode legacy explicit history removals against these exact metadata IDs.
      if(ledger&&ledger.bulkBitmap){
        var previous=decodeWatch(ledger.bulkBitmap,ids);
        ids.forEach(function(episode){
          if(previous[episode]&&(ledger.restored||[]).indexOf(episode)<0)protectedIds.push(episode);
        });
      }
      var inferred=pixaEpisodePlan(row,videos,bitmap,protectedIds,new Date().toISOString().slice(0,10));
      if(!inferred.length){status.textContent='No eligible earlier episodes were found.';return;}
      if(Object.keys(row.piEpisodes||{}).length+inferred.length>1500)
        throw new Error('This series exceeds the compatible episode history limit.');
      var counts=Object.create(null);
      inferred.forEach(function(episode){var season=episode.split(':')[1];counts[season]=(counts[season]||0)+1;});
      status.textContent=row.name+' · '+inferred.length+' earlier episodes can be inferred. Resume position and recorded dates will be kept.';
      Object.keys(counts).forEach(function(season){node('p','Season '+season+' · '+counts[season]+' episodes',preview);});
      var selected=Object.create(null);
      inferred.forEach(function(episode){
        var parts=episode.split(':'), label=node('label','S'+parts[1]+' E'+parts[2]+' ',preview);
        var box=node('input','',label);box.type='checkbox';box.checked=true;
        box.setAttribute('aria-label','Infer Season '+parts[1]+' Episode '+parts[2]);
        selected[episode]=box;
      });
      piButton(preview,'Apply and Journal Changes',function(){
        if(busy||request!==generation)return;
        var chosen=inferred.filter(function(id){return selected[id].checked;});
        if(!chosen.length){status.textContent='No episodes selected.';return;}
        busy=true;
        var markers=Object.assign({},row.piInferredEpisodes||{});
        var episodeStates=Object.assign({},row.piEpisodes||{});
        chosen.forEach(function(episode){bitmap[episode]=true;markers[episode]=true;episodeStates[episode]=true;});
        var next=Object.assign({},row,{state:Object.assign({},row.state,{watched:encodeWatch(bitmap,ids)}),
          piEpisodes:episodeStates,piInferredEpisodes:markers,_mtime:new Date().toISOString()});
        piNativeAsync('libraryReconcile',{expected:row,row:next}).then(function(result){
          preview.textContent='';status.textContent='Applied '+chosen.length+' inferred episode completions and saved a recovery journal.';
          piCloudSchedule(true);piReload();
        }).catch(function(error){status.textContent=error.message;}).then(function(){busy=false;});
      });
    }).catch(function(error){if(request===generation)status.textContent=error.message;}).then(function(){busy=false;});
  });
  piButton(card,'Undo Last Reconciliation',function(){
    if(busy||!confirm('Undo the last reconciliation if the series has not changed since it was applied?'))return;
    busy=true;generation++;preview.textContent='';
    piNativeAsync('libraryUndoReconcile',null).then(function(){
      status.textContent='Reconciliation undone.';piCloudSchedule(true);piReload();
    }).catch(function(error){status.textContent=error.message;}).then(function(){busy=false;});
  });
})();
