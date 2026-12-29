// Session data is separate from resume state and lifetime watched decisions.
var pixaJournal=(function(){
  var idle=30*60*1000, session=null, last=0, current=null, device, logical=0;
  var root=null, offset=0, generation=0, rows=[], faults=0;
  function uuid(){
    var bytes=new Uint8Array(16);window.crypto.getRandomValues(bytes);
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    var hex=Array.prototype.map.call(bytes,function(byte){return ('0'+byte.toString(16)).slice(-2);}).join('');
    return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  }
  function stamp(){
    logical=Math.max(Date.now(),logical+1);return logical;
  }
  function write(row){
    piData('journalPut',[Object.assign({},row)],function(error){
      if(error)faults++;
      else piCloudSchedule();
    });
  }
  function flush(){
    if(current&&current.data.end>current.saved){
      current.data.stamp=stamp();current.saved=current.data.end;write(current.data);
    }
  }
  function end(){flush();session=null;current=null;last=0;}
  function checkpoint(record,position,duration,finished){
    if(!record||record.pixaJournalCompleted||record.account!==auth||!auth||!piIdentifier(record.item)||!piIdentifier(record.video)||
      !isFinite(position)||!isFinite(duration)||duration<=0||position<0)return;
    var now=Date.now();
    if(!device){
      try{device=localStorage.getItem('pixaJournalDevice')||uuid();localStorage.setItem('pixaJournalDevice',device);}
      catch(error){device=device||uuid();}
    }
    if(!session||now-last>idle){end();session={id:uuid(),at:now};}
    last=now;
    if(!current||current.record!==record||current.data.video!==record.video){
      flush();
      var episode=record.video.match(/:(\d+):(\d+)$/);
      var meta=record.titleMeta||{};
      var episodeMeta=liteEpisodeContext&&liteEpisodeContext.videos&&liteEpisodeContext.videos.find(function(entry){return entry.id===record.video;});
      current={record:record,time:now,position:position,saved:0,data:{
        id:uuid(),session:session.id,sessionStart:session.at,device:device,profile:piProfile,
        item:record.item,video:record.video,type:record.mediaType==='series'?'series':'movie',
        name:String(meta.name||record.item).slice(0,180),
        episodeTitle:String(episodeMeta&&(episodeMeta.title||episodeMeta.name)||'').slice(0,180),
        poster:piPoster(meta.poster)?meta.poster:null,
        season:episode?Number(episode[1]):null,episode:episode?Number(episode[2]):null,
        at:now,startPosition:position,viewedSeconds:0,completed:false,source:'Pixa'
      }};
    }
    var event=current.data, elapsed=(now-current.time)/1000, advance=position-current.position;
    if(advance>0&&elapsed>0&&advance<=elapsed*2+0.5)event.viewedSeconds+=Math.min(advance,elapsed);
    current.time=now;current.position=position;
    if(event.completed)return;
    event.end=now;event.position=position;event.duration=duration;event.completed=!!finished;
    if(finished)record.pixaJournalCompleted=true;
    if(finished||!current.saved||now-current.saved>=10000){
      current.saved=now;event.stamp=stamp();write(event);
    }
  }
  function remove(event,whole){
    if(!confirm(whole?'Delete this viewing session? Watched status is retained.':'Delete this viewing event? Watched status is retained.'))return;
    var tombstone={id:whole?event.session:event.id,session:event.session,stamp:stamp(),deleted:true};
    piData('journalPut',[tombstone],function(error){
      if(error){faults++;return;}
      piCloudSchedule();show(root);
    });
  }
  function draw(){
    if(!root||!root.isConnected)return;
    root.textContent='';
    node('h3','Viewing Sessions',root);
    if(!rows.length)node('p','New playback sessions will appear here. Earlier activity is listed below.',root);
    var groups=Object.create(null);
    rows.forEach(function(event){
      if(typeof piHistoryClearTime==='function'){
        var row=libraryItems.find(function(item){return item._id===event.item;});
        if(event.at<=(Date.parse(piHistoryClearTime(row,event.video))||0))return;
      }
      if(!groups[event.session])groups[event.session]=[];
      groups[event.session].push(event);
    });
    Object.keys(groups).forEach(function(id){
      var list=groups[id].sort(function(a,b){return a.at-b.at;});
      var first=list[0], latest=list[list.length-1];
      var group=node('details','',root);
      var date=new Date(first.sessionStart||first.at);
      var duration=Math.round(list.reduce(function(sum,event){return sum+(event.viewedSeconds||0);},0)/60);
      node('summary',first.name+' · '+date.toLocaleString()+' – '+new Date(latest.end).toLocaleTimeString()+
        ' · '+list.length+' loaded · '+duration+' min',group);
      piButton(group,'Delete session',function(){remove(first,true);});
      list.forEach(function(event){
        var entry=node('div','',group);entry.className='pixaJournalEvent';
        var text=event.name+(event.episode==null?'':' · S'+event.season+' E'+event.episode)+
          (event.episodeTitle?' · '+event.episodeTitle:'')+(event.completed?' · Watched':' · Partial');
        piButton(entry,text,function(){detail({id:event.item,type:event.type,name:event.name,poster:event.poster});});
        node('small',new Date(event.at).toLocaleString(),entry);
        var bar=node('progress','',entry);bar.max=100;bar.value=event.completed?100:
          Math.max(0,Math.min(99,100*event.position/Math.max(event.duration,1)));
        piButton(entry,'Delete event',function(){remove(event,false);});
      });
    });
    if(offset%120===0&&offset>0)piButton(root,'More viewing events',load);
  }
  function load(){
    var run=generation;
    piData('journalGet',offset,function(error,page){
      if(run!==generation||!root||!root.isConnected)return;
      if(error||!Array.isArray(page)){node('p','Viewing sessions are temporarily unavailable.',root);return;}
      rows=rows.concat(page);offset+=page.length;draw();
    });
  }
  function show(target){root=target;offset=0;rows=[];generation++;if(root)load();}

  function sync(config,account){
    // A separate profile avoids handing unknown event records to older clients.
    var profile=piProfile+'-journal-v1', key='pixaJournalSync:'+config.origin+':'+config.owner;
    var state={cursor:0};
    try{state=JSON.parse(localStorage.getItem(key)||'null')||state;}catch(error){}
    var token=account.access_token, base='/rest/v1/pi_records?select=record_id,revision,payload&profile=eq.'+encodeURIComponent(profile);
    function pull(){
      return piCloudHTTP(config,base+'&revision=gt.'+state.cursor+'&order=revision.asc&limit=100','GET',null,token).then(function(page){
        if(!Array.isArray(page))throw new Error('Invalid journal page');
        if(!page.length)return;
        return piNativeAsync('journalRemote',page.map(function(row){return row.payload;})).then(function(){
          state.cursor=page[page.length-1].revision;localStorage.setItem(key,JSON.stringify(state));
          if(page.length===100)return pull();
        });
      });
    }
    function push(){
      return piNativeAsync('journalPending',0).then(function(batch){
        if(!Array.isArray(batch)||!batch.length)return;
        var filter=batch.map(function(row){return row.id;}).join(',');
        return piCloudHTTP(config,base+'&record_id=in.('+filter+')','GET',null,token).then(function(remote){
          var index=Object.create(null), winners=[], send=[];
          remote.forEach(function(row){index[row.record_id]=row;});
          batch.forEach(function(local){
            var other=index[local.id], stored=other&&other.payload;
            if(stored&&(!!stored.deleted===!!local.deleted&&stored.stamp>=local.stamp||stored.deleted&&!local.deleted)){
              winners.push(stored);return;
            }
            send.push({record_id:local.id,revision:other?other.revision:0,payload:local});
          });
          return piNativeAsync('journalRemote',winners).then(function(){
            if(!send.length)return [];
            return piCloudHTTP(config,'/rest/v1/rpc/pi_push','POST',{p_profile:profile,p_rows:send},token);
          }).then(function(results){
            if(results.length!==send.length||results.some(function(row){return row.conflict;}))
              throw new Error('Journal revision changed; pending events retained.');
            return piNativeAsync('journalAck',batch).then(function(){if(batch.length===60)return push();});
          });
        });
      });
    }
    return pull().then(push).catch(function(){faults++;return null;});
  }
  document.addEventListener('visibilitychange',function(){if(document.hidden)flush();});
  window.addEventListener('pagehide',flush);
  return {checkpoint:checkpoint,end:end,show:show,sync:sync,faults:function(){return faults;}};
})();
