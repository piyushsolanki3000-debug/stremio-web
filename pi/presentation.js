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
var piThumbnailPending=Object.create(null), piWarmPosters=new Map(), piWarmPostersSize=0;
function piNormalizedPoster(url){
  return piPoster(url)?url.replace(/\/t\/p\/(?:original|w(?:500|780|1280))\//,'/t/p/w342/'):'';
}
function piKeepWarmPoster(url,source){
  if(source.length>400000)return;
  if(piWarmPosters.has(url))piWarmPostersSize-=piWarmPosters.get(url).length;
  piWarmPosters.delete(url);piWarmPosters.set(url,source);piWarmPostersSize+=source.length;
  while(piWarmPostersSize>3*1024*1024||piWarmPosters.size>32){
    var oldest=piWarmPosters.keys().next().value;
    piWarmPostersSize-=piWarmPosters.get(oldest).length;piWarmPosters.delete(oldest);
  }
}
function piThumbnail(url,done){
  if(piWarmPosters.has(url)){
    var warm=piWarmPosters.get(url);
    piKeepWarmPoster(url,warm);
    done(warm);
    return;
  }
  if(piThumbnailPending[url]){piThumbnailPending[url].push(done);return;}
  piThumbnailPending[url]=[done];
  piData('posterThumbnail',url,function(error,result){
    var callbacks=piThumbnailPending[url];
    delete piThumbnailPending[url];
    var source=!error&&typeof result==='string'?result:url;
    if(source!==url)piKeepWarmPoster(url,source);
    callbacks.forEach(function(callback){callback(source);});
  });
}
function piPosterImage(media,image,label){
  var id=media.id||media._id, stored=piNormalizedPoster(piArtCache[id])||piNormalizedPoster(media.poster);
  image.classList.add('piArtPending');
  function run(done){
    var tried=Object.create(null), lookedUp=false, total=0, completed=false;
    var timer;
    function complete(){
      if(completed)return;completed=true;
      clearTimeout(timer);image.onload=image.onerror=null;done();
    }
    function resolve(){
      if(lookedUp||media.type==='person'||!tmdbKey()||!image.isConnected||liteNativeIsolating())return complete();
      lookedUp=true;
      tmdbFind({id:id,type:media.type},function(error,title){
        var poster=!error&&title&&tmdbImage(title.poster_path,'w342');
        if(!poster||!image.isConnected)return complete();
        set(poster);
      });
    }
    function set(url){
      if(!url||tried[url]||total>=3)return resolve();
      tried[url]=true;var attempt=++total;
      image.onload=function(){
        function reveal(){
          if(completed||attempt!==total)return;
          if(!image.naturalWidth||!image.naturalHeight){if(image.onerror)image.onerror();return;}
          image.classList.remove('piArtPending');image.classList.add('piArtReady');
          label.hidden=true;piRememberPoster(id,url);complete();
        }
        if(typeof image.decode==='function')image.decode().then(reveal,function(){if(attempt===total&&image.onerror)image.onerror();});
        else reveal();
      };
      image.onerror=function(){
        if(completed||attempt!==total)return;
        clearTimeout(timer);
        if(/\/w(?:342|500)\//.test(url))set(url.replace(/\/w(?:342|500)\//,'/w185/'));
        else resolve();
      };
      piThumbnail(url,function(src){
        if(completed||attempt!==total)return;
        if(!image.isConnected){complete();return;}
        timer=setTimeout(function(){if(image.onerror)image.onerror();},14000);
        image.src=src;
      });
    }
    if(stored)set(stored);else resolve();
  }
  var queued=false;
  image.piEnqueuePoster=function(){
    if(queued)return;
    queued=true;
    var bounds=image.getBoundingClientRect();
    var job={image:image,run:run};
    if(bounds.bottom>0&&bounds.top<window.innerHeight)piArtJobs.unshift(job);
    else piArtJobs.push(job);
    piArtPump();
  };
  if(window.IntersectionObserver){
    if(!piArtObserver)piArtObserver=new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if(!entry.isIntersecting)return;
        piArtObserver.unobserve(entry.target);
        if(entry.target.piEnqueuePoster)entry.target.piEnqueuePoster();
      });
    },{rootMargin:'180px'});
    var bounds=image.getBoundingClientRect();
    if(bounds.width>0&&bounds.height>0&&bounds.bottom>0&&bounds.top<window.innerHeight)image.piEnqueuePoster();
    else {
      var target=image.parentNode&&image.parentNode.matches('.piArtFrame,.piSharedTile')?image.parentNode:image;
      target.piEnqueuePoster=image.piEnqueuePoster;
      piArtObserver.observe(target);
    }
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
// Size flex cells from each container's content width, then remeasure after rotation.
function piSizeGrids(){
  ['results','serviceResults','libraryresults'].forEach(function(id){piSizeGrid(el(id));});
  if(typeof piLikedGrid!=='undefined')piSizeGrid(piLikedGrid);
}
function piSizeGrid(container){
  if(!container||container.clientWidth<100)return;
  var style=getComputedStyle(container);
  var width=container.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0);
  var columns=Math.max(2,Math.floor(width/136));
  container.style.setProperty('--pi-cell',Math.floor(width/columns*100)/100+'px');
}
var piGridFrame=0;
function piRequestGrid(){
  if(piGridFrame)return;
  piGridFrame=requestAnimationFrame(function(){piGridFrame=0;piSizeGrids();});
}
window.addEventListener('resize',piRequestGrid);
if(window.ResizeObserver){
  var piGridObserver=new ResizeObserver(piRequestGrid);
  ['results','serviceResults','libraryresults'].forEach(function(id){
    if(el(id))piGridObserver.observe(el(id));
  });
}else if(window.MutationObserver){
  var piGridVisibility=new MutationObserver(piRequestGrid);
  ['discover','libPanel','discoverCatalog','results','serviceResults','libraryresults'].forEach(function(id){
    if(el(id))piGridVisibility.observe(el(id),{attributes:true,attributeFilter:['hidden']});
  });
}
window.addEventListener('orientationchange',piRequestGrid);
var piShowPage=show, piDetailReturnScroll=null;
show=function(id){
  if(id==='player'&&!el('detail').hidden)piDetailReturnScroll=window.pageYOffset;
  var returning=id==='detail'&&!el('player').hidden&&piDetailReturnScroll!==null;
  piShowPage(id);
  if(returning){window.scrollTo(0,piDetailReturnScroll);piDetailReturnScroll=null;}
  piRequestGrid();
  if(id==='discover'&&typeof piRefreshCollections==='function')piRefreshCollections();
};
piRequestGrid();

function piSearchPoster(card,title,kind){
  card.classList.add('piSearchPoster');
  var name=title.title||title.name||'Title';
  card.setAttribute('aria-label',name);
  var frame=node('span','',card);frame.className='piArtFrame';
  var label=node('span',name,frame), image=node('img','',frame);image.alt='';
  if(kind==='person'){
    card.classList.add('piSearchPerson');
    node('span',name,card).className='piSearchPersonName';
  }
  piPosterImage({id:'tmdb:'+kind+':'+title.id,type:kind==='tv'?'series':kind,
    poster:kind==='person'?tmdbImage(title.profile_path,'w185'):tmdbImage(title.poster_path,'w342')},image,label);
}
