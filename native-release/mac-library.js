(function(){
  var tab='library', expanded=false;
  var dashboard=piContinueLibrary, calendar=el('pixaCalendar');
  var calendarButton=Array.prototype.find.call(piLibraryHeader.querySelectorAll('button'),function(button){
    return button.textContent==='Release Calendar';
  });
  piLibraryHeader.classList.add('pixaTabs');
  pixaBrowseButton.remove();
  var back=piButton(piLibraryPanel,'‹ Back to Library',function(){
    expanded=false;applyMode();window.scrollTo(0,savedScroll);
  });
  back.className='pixaBack';piLibraryPanel.insertBefore(back,piLibraryMain);
  var savedScroll=0;
  function applyMode(){
    dashboard.hidden=tab==='calendar'||expanded;
    calendar.hidden=tab!=='calendar';
    piLikedPanel.hidden=true;
    piLibraryMain.hidden=!expanded;
    piLibraryResults.hidden=!expanded;
    piLibraryResults.classList.toggle('pixaLibraryDashboardHidden',!expanded);
    back.hidden=!expanded;
    piLibraryHeader.hidden=expanded;
    piInLibraryTab.setAttribute('aria-pressed',String(tab==='library'));
    piLikedTab.setAttribute('aria-pressed',String(tab==='liked'));
    calendarButton.setAttribute('aria-pressed',String(tab==='calendar'));
  }
  function change(next){
    tab=next;expanded=false;applyMode();
    if(next==='calendar'){
      pixaCalendar();
      var close=calendar.querySelector('button');
      if(close)close.remove();
    }else piRenderLibraryExtras();
  }
  piInLibraryTab.onclick=function(){change('library');};
  piLikedTab.onclick=function(){change('liked');};
  calendarButton.onclick=function(){change('calendar');};
  pixaLibraryView=applyMode;
  piLibraryMode=function(liked){change(liked?'liked':'library');};
  function openSaved(){
    savedScroll=window.scrollY;expanded=true;applyMode();
    el('library').click();window.scrollTo(0,0);
  }
  function row(name,items,action){
    if(!items.length)return;
    var rail=piRail(dashboard,name), cursor=0;
    if(name==='Continue Watching')rail.classList.add('piMacContinue');
    function append(){
      items.slice(cursor,cursor+18).forEach(function(record){
        piCard(rail,Object.assign({},record,{id:record._id,quickResume:false,
          resumeVideo:record.state&&record.state.video_id}));
      });
      cursor+=18;
    }
    append();
    rail.addEventListener('scroll',function(){
      if(cursor<items.length&&rail.scrollWidth-rail.scrollLeft-rail.clientWidth<180)append();
    },{passive:true});
    if(action||items.length>18)piButton(rail.parentNode.querySelector('h2'),'See All',action||function(){
      pixaMacPresentation.open(name,'From your Library',function(root){
        var grid=node('div','',root);grid.className='pixaExpandedGrid';
        var more;
        var offset=0;
        function next(){
          items.slice(offset,offset+30).forEach(function(record){
            piCard(grid,Object.assign({},record,{id:record._id,quickResume:false}));
          });
          offset+=30;if(more)more.hidden=offset>=items.length;
        }
        next();
        if(offset<items.length){more=piButton(root,'Load more',next);more.className='pixaExplore';}
      });
    });
  }
  piRenderLibraryExtras=function(){
    if(tab==='calendar'||expanded)return;
    var offsets=Object.create(null);
    Array.prototype.forEach.call(dashboard.querySelectorAll('.homeShelf'),function(shelf){
      offsets[shelf.getAttribute('data-shelf')]=((shelf.querySelector('.shelfRow,.piMacContinue')||{}).scrollLeft||0);
    });
    dashboard.textContent='';
    var saved=libraryItems.filter(function(record){return !record.removed&&!record.temp;});
    var likes=libraryItems.filter(function(record){return record.piLiked;}).sort(function(a,b){
      return String(b.piLikedAt||b._mtime).localeCompare(String(a.piLikedAt||a._mtime));
    });
    if(tab==='liked'){
      row('Liked Movies',likes.filter(function(record){return record.type==='movie';}));
      row('Liked TV Shows',likes.filter(function(record){return record.type==='series';}));
    }else{
      row('Continue Watching',libraryItems.filter(function(record){
        var state=record.state;
        return state&&state.video_id&&state.timeOffset>1000&&state.duration>state.timeOffset;
      }).sort(function(a,b){return String(b._mtime).localeCompare(String(a._mtime));}));
      row('Added to Library',saved,openSaved);
      row('New Episodes in Your Library',pixaNewEpisodeRows);
      row('Saved but Not Started',saved.filter(function(record){
        return !piIsWatched(record)&&!(record.state&&(record.state.timeOffset>=120000||record.state.lastWatched));
      }));
      row('Recently Watched',libraryItems.filter(piViewingDate).sort(function(a,b){return piViewingDate(b).localeCompare(piViewingDate(a));}));
      row('Rediscover Your Library',saved.filter(function(record){return Date.now()-Date.parse(record._mtime||record._ctime)>90*86400000;}));
      row('Worth Watching Again',saved.filter(function(record){return record.piLiked&&piIsWatched(record);}));
    }
    if(!dashboard.children.length)node('p',tab==='liked'?'Liked titles appear here.':'Saved titles and viewing activity appear here.',dashboard).className='pixaQuiet';
    Array.prototype.forEach.call(dashboard.querySelectorAll('.homeShelf'),function(shelf){
      shelf.querySelector('.shelfRow').scrollLeft=offsets[shelf.getAttribute('data-shelf')]||0;
    });
  };
  applyMode();piRenderLibraryExtras();
})();
