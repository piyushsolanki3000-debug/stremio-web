// The image must have layout before IntersectionObserver can start the request.
var piArtJobs=[],piArtActive=0,piArtObserver=null;
var piArtCache=Object.create(null);
try{piArtCache=JSON.parse(localStorage.getItem('piPosterCacheV1')||'{}');}catch(error){}
function piRememberPoster(id,url){
  if(!piIdentifier(id)||!piPoster(url)||piArtCache[id]===url)return;
  piArtCache[id]=url;
  var keys=Object.keys(piArtCache);
  if(keys.length>240)delete piArtCache[keys[0]];
  try{localStorage.setItem('piPosterCacheV1',JSON.stringify(piArtCache));}catch(error){}
}
function piArtPump(){
  if(liteNativeIsolating())return;
  while(piArtActive<4&&piArtJobs.length){
    var task=piArtJobs.shift();
    if(!task.image.isConnected)continue;
    piArtActive++;
    task.run(function(){piArtActive--;piArtPump();});
  }
}
window.addEventListener('scroll',piArtPump,{passive:true});
document.addEventListener('visibilitychange',piArtPump);
function piPosterImage(media,image,label){
  var id=media.id||media._id, stored=piPoster(media.poster)||piPoster(piArtCache[id]);
  image.classList.add('piArtPending');
  function run(done){
    var tried=Object.create(null), lookedUp=false, total=0;
    var timer;
    function complete(){
      clearTimeout(timer);image.onload=image.onerror=null;done();
    }
    function resolve(){
      if(lookedUp||!tmdbKey()||!image.isConnected||liteNativeIsolating())return complete();
      lookedUp=true;
      tmdbFind({id:id,type:media.type},function(error,title){
        var poster=!error&&title&&tmdbImage(title.poster_path,'w342');
        if(!poster||!image.isConnected)return complete();
        set(poster);
      });
    }
    function set(url){
      if(!url||tried[url]||total>=3)return resolve();
      tried[url]=true;total++;
      image.onload=function(){
        image.classList.remove('piArtPending');image.classList.add('piArtReady');
        label.hidden=true;piRememberPoster(id,url);complete();
      };
      image.onerror=function(){
        clearTimeout(timer);
        if(/\/w(?:342|500)\//.test(url))set(url.replace(/\/w(?:342|500)\//,'/w185/'));
        else resolve();
      };
      timer=setTimeout(function(){if(image.onerror)image.onerror();},14000);
      image.src=url;
    }
    if(stored)set(stored);else resolve();
  }
  image.piEnqueuePoster=function(){
    if(piArtJobs.length<300)piArtJobs.push({image:image,run:run});
    piArtPump();
  };
  if(window.IntersectionObserver){
    if(!piArtObserver)piArtObserver=new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if(!entry.isIntersecting)return;
        piArtObserver.unobserve(entry.target);
        entry.target.piEnqueuePoster();
      });
    },{rootMargin:'180px'});
    piArtObserver.observe(image);
  }else image.piEnqueuePoster();
}
var piOldTMPoster=tmPoster;
tmPoster=function(media,image){
  if(!image.parentNode||!image.parentNode.matches('.tile'))return piOldTMPoster(media,image);
  if(image.classList.contains('piArtPending')||image.classList.contains('piArtReady'))return;
  var tile=image.parentNode;
  tile.classList.add('piSharedTile');
  var fallback=node('span',media.name||image.alt||'Artwork unavailable',tile);fallback.className='piTileFallback';
  piPosterImage(media,image,fallback);
};
var piContextOverlay=null;
function piContextClose(){
  if(piContextOverlay){piContextOverlay.remove();piContextOverlay=null;}
}
function piAttachContext(card,media,mode){
  card.classList.add('piTouchCard');
  card.setAttribute('aria-haspopup','menu');
  card.setAttribute('aria-description','Hold for actions, or use the context menu key.');
  var timeout,start,held=false;
  function cancel(){clearTimeout(timeout);start=null;}
  function open(){
    cancel();held=true;piOpenContext(card,media,mode);
  }
  card.addEventListener('touchstart',function(event){
    cancel();held=false;
    if(event.touches.length!==1)return;
    start=event.touches[0];timeout=setTimeout(open,520);
  },{passive:true});
  card.addEventListener('touchmove',function(event){
    if(start&&(event.touches.length!==1||Math.abs(event.touches[0].clientX-start.clientX)>10||
        Math.abs(event.touches[0].clientY-start.clientY)>10))cancel();
  },{passive:true});
  card.addEventListener('touchend',cancel);
  card.addEventListener('touchcancel',cancel);
  card.addEventListener('contextmenu',function(event){event.preventDefault();open();});
  card.addEventListener('keydown',function(event){
    if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){event.preventDefault();open();}
  });
  card.addEventListener('click',function(event){
    if(held){event.preventDefault();event.stopImmediatePropagation();held=false;}
  },true);
  var host=node('div','',card.parentNode);
  host.className='piContextHost';
  card.parentNode.insertBefore(host,card);host.appendChild(card);
  var accessible=node('button','⋯',host);
  accessible.type='button';accessible.className='piContextAccess';
  accessible.setAttribute('aria-label','Actions for '+media.name);
  accessible.onclick=function(){piOpenContext(card,media,mode);};
}
function piOpenContext(card,media,mode){
  piContextClose();
  var record=libraryItems.find(function(row){return row._id===media.id||row._id===media._id||row.type===media.type&&row.piTMDB&&String(row.piTMDB)===piTMDBID(media);});
  var member=record&&!record.removed&&!record.temp;
  var overlay=node('div','',document.body);overlay.className='piContextOverlay';piContextOverlay=overlay;
  var panel=node('div','',overlay);panel.className='piContextMenu';panel.setAttribute('role','menu');
  node('strong',media.name,panel);
  function action(label,handler){
    var button=piButton(panel,label,function(){piContextClose();handler();});
    button.setAttribute('role','menuitem');
  }
  function update(edit){
    function save(m){piUpdateTitle(m,record||m,edit,function(error){if(error)alert(error.message);});}
    if(record){save(Object.assign({},media,{id:record._id}));return;}
    var tmdbId=piTMDBID(media);
    if(!tmdbId){save(media);return;}
    tmdb(piKind(media)+'/'+tmdbId+'/external_ids',function(error,result){
      if(error){alert('Unable to verify the title ID. Try again.');return;}
      var mapped=result&&/^tt\d+$/.test(result.imdb_id||'')?result.imdb_id:media.id;
      save(Object.assign({},media,{id:mapped,tmdbId:Number(tmdbId)}));
    });
  }
  if(mode==='recommend')action('×  Not Interested',function(){
    var dismissed=pref('piDismissed',{});dismissed[media.id]=media.name;
    putPref('piDismissed',dismissed);piRefreshPersonal();
  });
  if(mode==='resume')action('×  Remove from Continue Watching',function(){
    update(function(row){
      var st=row.state||{};
      if(st.video_id)localStorage.removeItem('liteProgress:'+row._id+':'+st.video_id);
      st.timeOffset=0;st.duration=0;row.state=st;
    });
  });
  else{
    action(record&&record.piLiked?'♥  Unlike':'♡  Like',function(){
      update(function(row,now){row.piLiked=!row.piLiked;row.piLikedAt=row.piLiked?now:'';});
    });
    action(member?'✓  Remove from Library':'+  Add to Library',function(){
      update(function(row){row.removed=!row.removed&&!row.temp;row.temp=false;});
    });
  }
  action('Close',function(){card.focus();});
  overlay.onclick=function(event){if(event.target===overlay){piContextClose();card.focus();}};
  overlay.onkeydown=function(event){if(event.key==='Escape'){piContextClose();card.focus();}};
  var bounds=card.getBoundingClientRect();
  panel.style.left=Math.max(10,Math.min(bounds.left,window.innerWidth-panel.offsetWidth-10))+'px';
  panel.style.top=Math.max(10,Math.min(bounds.bottom+6,window.innerHeight-panel.offsetHeight-10))+'px';
  panel.querySelector('button').focus();
}
