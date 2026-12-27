// A document-flow actor page. The browser viewport is the sole scroll container.
var pixaCast=(function(){
  var active=null;
  function open(person,parent,media){
    if(active)active.close();
    if(!person.tmdbId||!tmdbKey())return legacyActorProfile(person,parent);
    var origin=document.activeElement, scroll=window.scrollY;
    var previous=parent.closest('#detail,#homeSearchPanel,#searchPanel,#homePanel')||el('detail');
    // The centered title leaves its originating browse panel visible under an inert scrim.
    // Cover both panels while the actor route owns the document viewport.
    var covered=[];
    function cover(region){
      if(!region||covered.indexOf(region)>=0)return;
      covered.push(region);region.classList.add('pixaCastCovered');
    }
    function uncover(){
      covered.forEach(function(region){region.classList.remove('pixaCastCovered');});
      covered=[];
    }
    function coverTitleAndBrowse(){
      cover(previous);
      cover(el(lastBrowse));
    }
    coverTitleAndBrowse();
    document.body.classList.add('pixaCastVisible');
    var page=node('section','',document.body);
    page.id='actorProfile';page.className='pixaCastPage';
    page.setAttribute('aria-label',person.name||'Actor filmography');
    var close=node('button','‹ Back',page);
    close.className='pixaCastBack';
    close.setAttribute('aria-label','Close filmography');
    var head=node('div','',page);head.className='actorHead';
    var portrait=person.image&&(person.image.medium||person.image.original);
    if(/^https:\/\//.test(portrait||'')){
      var photo=node('img','',head);photo.alt='';
      pixaIPad.lazyArtwork(photo,portrait);
    }
    node('h2',person.name||'Actor',head);
    var state=active={page:page,title:null,offset:0,close:dismiss,cover:function(){coverTitleAndBrowse();cover(el('detail'));}};
    function dismiss(){
      if(active!==state)return;
      active=null;document.body.classList.remove('pixaCastVisible');page.remove();uncover();
      if(state.visited&&media)detail(media);
      else if(state.visited)show(lastBrowse);
      if(origin&&origin.isConnected)origin.focus();
      window.scrollTo(0,scroll);
    }
    close.onclick=dismiss;
    page.onkeydown=function(event){if(event.key==='Escape')dismiss();};
    close.focus();window.scrollTo(0,0);
    var status=node('p','Loading credits…',page);
    var request='person/'+person.tmdbId+'/combined_credits';
    pixaIPad.filmography(request,function(error,data){
      if(active!==state)return;
      if(error||!data||!Array.isArray(data.cast)){status.textContent='Credits unavailable.';return;}
      status.remove();
      ['movie','tv'].forEach(function(kind){
        var shelf=node('section','',page);
        node('h3',kind==='movie'?'Movies':'TV appearances',shelf);
        var grid=node('div','',shelf);grid.className='pixaCastGrid';
        var seen=Object.create(null);
        var rows=data.cast.concat(data.crew||[]).filter(function(row){
          if(row.media_type!==kind||!row.id||seen[row.id])return false;
          seen[row.id]=true;return true;
        }).sort(function(a,b){
          return String(b.release_date||b.first_air_date||'').localeCompare(String(a.release_date||a.first_air_date||''));
        });
        var offset=0, more=node('button','Show more titles',shelf);
        function append(){
          var batch=document.createDocumentFragment();
          rows.slice(offset,offset+24).forEach(function(row){
            var title=piTitle(row,kind);
            var card=node('button','',batch);card.className='pixaCastPoster';
            card.setAttribute('aria-label',title.name);
            var fallback=node('span',title.name,card);
            var image=node('img','',card);image.alt='';
            piPosterImage(title,image,fallback);
            card.onclick=function(){
              detail(title,function(){
                if(active!==state||page.hidden)return false;
                state.offset=window.scrollY;
                state.visited=true;state.title=title.id;
                page.hidden=true;
                document.body.classList.remove('pixaCastVisible');
                uncover();
                return true;
              });
            };
          });
          grid.appendChild(batch);offset+=24;more.hidden=offset>=rows.length;
        }
        more.onclick=append;append();
        if(!rows.length)node('p','No credits returned.',shelf);
      });
    });
  }
  function titleBack(button){
    var state=active;
    if(!state||!state.title||!state.page.hidden)return;
    button.onclick=function(){
      if(active!==state)return;
      state.cover();
      state.page.hidden=false;state.title=null;document.body.classList.add('pixaCastVisible');
      window.scrollTo(0,state.offset);
      requestAnimationFrame(function(){window.scrollTo(0,state.offset);});
    };
  }
  return {open:open,titleBack:titleBack};
})();
