(function(){
  function putHeading(shelf,action){
    var heading=shelf.querySelector('h2');
    if(!heading)return;
    var line=document.createElement('div');
    line.className='pixaSectionHeading';
    heading.replaceWith(line);line.appendChild(heading);
    if(action){
      var button=piButton(line,'Explore ›',action);
      button.className='pixaExplore';button.setAttribute('aria-label','Explore '+heading.textContent);
    }
  }
  var originalRail=piRail;
  piRail=function(root,title){
    var rail=originalRail(root,title);
    if(el('homeCatalogs').contains(rail))rail.pixaRestoreX=homeOffsets[title]||0;
    putHeading(rail.parentNode);
    return rail;
  };
  var originalButton=piButton;
  piButton=function(parent,title,action){
    if(title==='See All'&&parent&&parent.tagName==='H2'&&parent.parentNode.classList.contains('pixaSectionHeading')){
      var entry=originalButton(parent.parentNode,'Explore ›',action);
      entry.className='pixaExplore';entry.setAttribute('aria-label','Explore '+parent.textContent);
      return entry;
    }
    return originalButton(parent,title,action);
  };
  function quiet(parent,message){
    var status=node('p',message,parent);status.className='pixaQuiet';status.setAttribute('role','status');return status;
  }
  function lazy(target,run){
    if(!window.IntersectionObserver){run();return;}
    var observer=new IntersectionObserver(function(entries){
      if(!target.isConnected){observer.disconnect();return;}
      if(entries[0].isIntersecting){observer.disconnect();run();}
    },{rootMargin:'180px 0px'});
    observer.observe(target);
  }
  var homeSignature='',homeOffsets=Object.create(null);
  var discover=el('discover'), catalog=el('discoverCatalog'), highlights=el('discoverHighlights');
  var categoryRows=node('div','',catalog), categoryKey='';
  catalog.classList.add('pixaCategories');
  var tabs=el('discoverCatalogButton').parentNode;tabs.classList.add('pixaTabs');
  el('discoverCatalogButton').textContent='Categories';
  pixaDynamicPanel.classList.add('pixaDiscard');
  pixaServicePanel.classList.add('pixaDiscard');
  Array.prototype.forEach.call(tabs.querySelectorAll('button'),function(button){
    if(button!==el('discoverCatalogButton')&&button!==el('discoverHighlightsButton'))button.remove();
  });
  var searchShortcut=piButton(tabs,'Search',function(){el('homeSearchToggle').click();});
  searchShortcut.className='pixaExplore pixaSearchShortcut';
  searchShortcut.setAttribute('aria-label','Search from Discover');
  tabs.after(searchShortcut);
  Array.prototype.forEach.call(catalog.children,function(child){
    if(child!==categoryRows)child.classList.add('pixaDiscard');
  });
  if(typeof piCollectionSelect!=='undefined'){
    var collections=piCollectionSelect.parentNode;
    if(collections&&collections!==discover&&collections!==highlights)collections.classList.add('pixaDiscard');
    else piCollectionSelect.classList.add('pixaDiscard');
    if(typeof piCollectionResults!=='undefined')piCollectionResults.classList.add('pixaDiscard');
  }
  var destination=node('section','',discover);destination.id='pixaMacDestination';destination.hidden=true;
  var origin=null, mode='highlights';
  var mediaPage=node('section','',discover);mediaPage.id='pixaPersonalMedia';mediaPage.hidden=true;
  var mediaTabs={};
  [['movie','Movies'],['tv','TV Shows']].forEach(function(entry){
    var button=piButton(tabs,entry[1],function(){dashboard(entry[0]);});
    tabs.insertBefore(button,el('discoverCatalogButton'));
    mediaTabs[entry[0]]=button;
  });
  function dashboard(next,restore){
    destination.hidden=true;tabs.hidden=false;mode=next;discover.classList.remove('pixaBrowsingDestination');
    catalog.hidden=next!=='categories';highlights.hidden=next!=='highlights';
    el('discoverCatalogButton').setAttribute('aria-pressed',String(!catalog.hidden));
    el('discoverHighlightsButton').setAttribute('aria-pressed',String(!highlights.hidden));
    mediaPage.hidden=!mediaTabs[next];
    Object.keys(mediaTabs).forEach(function(kind){
      mediaTabs[kind].setAttribute('aria-pressed',String(next===kind));
    });
    if(!catalog.hidden)categories();
    else if(!mediaPage.hidden)personalPage(next);
    else loadDiscoverHighlights();
    if(!restore)window.scrollTo(0,0);
  }
  toggleDiscoverCatalog=function(open){dashboard(open?'categories':'highlights');};
  el('discoverCatalogButton').onclick=function(){dashboard('categories');};
  el('discoverHighlightsButton').onclick=function(){dashboard('highlights');};
  // The legacy category listener is attached to the original button and would
  // fetch a second set of hidden rows. Replace it while keeping its DOM ID.
  var oldCategory=el('discoverCatalogButton'), categoryButton=oldCategory.cloneNode(true);
  oldCategory.replaceWith(categoryButton);categoryButton.onclick=function(){dashboard('categories');};
  el('discoverNav').onclick=function(){show('discover');dashboard(mode,true);};
  var showPage=show;
  show=function(page){
    if(activeQuickActions){activeQuickActions.remove();activeQuickActions=null;}
    if(page!=='homeSearchPanel')piMacCancelSearch();
    return showPage(page);
  };
  function open(title,subtitle,render){
    var nested=!destination.hidden&&!discover.hidden;
    if(!nested){
      origin={page:lastBrowse,scroll:window.scrollY,mode:mode};
    }
    show('discover');
    var previous=null;
    if(nested&&destination.firstChild){
      var content=document.createDocumentFragment();
      previous={content:content,scroll:window.scrollY};
      while(destination.firstChild)content.appendChild(destination.firstChild);
    }
    if(!nested)destination.textContent='';
    destination.hidden=false;tabs.hidden=true;discover.classList.add('pixaBrowsingDestination');
    catalog.hidden=true;highlights.hidden=true;mediaPage.hidden=true;
    var back=piButton(destination,'‹ Back',function(){
      if(previous){
        destination.textContent='';destination.appendChild(previous.content);
        Array.prototype.forEach.call(destination.querySelectorAll('.shelfRow'),function(rail){
          if(rail.pixaResume)rail.pixaResume();
        });
        requestAnimationFrame(function(){window.scrollTo(0,previous.scroll);});
        return;
      }
      var target=origin;
      origin=null;destination.hidden=true;tabs.hidden=false;discover.classList.remove('pixaBrowsingDestination');
      if(!target||target.page==='discover')dashboard(target?target.mode:mode,true);
      else show(target.page);
      if(target)requestAnimationFrame(function(){window.scrollTo(0,target.scroll);});
    });
    back.className='pixaBack';
    node('h1',title,destination).className='pixaDestinationTitle';
    if(subtitle)quiet(destination,subtitle);
    render(destination);
    window.scrollTo(0,0);
  }
  function primaryEntry(entry,network,kind,sort){
    return pixaDiscovery.query(kind,entry.region||pixaRegion(),entry.id,network,sort).replace(/&page=1$/,'')+
      (network?'':'&with_watch_monetization_types=flatrate');
  }
  function remoteList(rail,collection,options){
    var page=1,busy=false,done=false,seen=Object.create(null), policy=pixaPolicy();
    var status=quiet(rail.parentNode,'Loading…');
    status.classList.add('pixaRailStatus');
    var retry=piButton(rail.parentNode,'Retry',load);retry.hidden=true;retry.className='pixaExplore';
    var sentinel=node('span','',rail);sentinel.className='pixaRailEnd';
    function stop(){if(observer)observer.disconnect();sentinel.remove();}
    function load(){
      if(busy||done||!rail.isConnected||!rail.getClientRects().length||liteNativeIsolating())return;
      busy=true;retry.hidden=true;
      var url=collection.path+(collection.path.indexOf('?')<0?'?':'&')+'page='+page;
      if(/^discover\//.test(url)&&policy.languages.length===1&&!policy.unknown)
        url+='&with_original_language='+policy.languages[0];
      piCollectionFetch(url,function(error,data){
        if(!rail.isConnected){busy=false;return;}
        if(error||!data||!Array.isArray(data.results)){
          busy=false;status.hidden=false;status.textContent='Could not load this collection.';
          retry.hidden=false;return;
        }
        var entries=data.results.filter(function(row){
          return row.id&&!row.adult&&!seen[row.id]&&pixaDiscovery.eligible(row.original_language,policy.languages,policy.unknown)&&
            (!collection.genre||(row.genre_ids||[]).indexOf(collection.genre)>=0)&&
            (!collection.recommend||recommended(row,collection.kind,policy))&&
            (!collection.recommend||(!pixaSetting('dismissed:tmdb:'+collection.kind+':'+row.id,false)&&
             !pref('piDismissed',{})['tmdb:'+collection.kind+':'+row.id]&&
             !(row.genre_ids||[]).some(function(id){return policy.excludedGenres.indexOf(String(id))>=0;})&&
             (row.release_date||row.first_air_date||'')<=new Date().toISOString().slice(0,10)));
        });
        if(collection.watch){
          var records=Object.create(null);
          libraryItems.forEach(function(record){
            if(piKind(record)===collection.kind){
              var id=record.piTMDB||piTMDBID({id:record._id});
              if(id)records[id]=record;
            }
          });
          entries=entries.filter(function(row){
            var record=records[row.id], watched=record&&piIsWatched(record);
            if(collection.watch==='watched')return watched;
            if(collection.watch==='unwatched')return !watched;
            var state=record&&record.state;
            return !!(state&&state.timeOffset>0&&(!state.duration||state.timeOffset<state.duration)&&!watched);
          });
        }
        if(collection.runtime||collection.recent){
          var pending=entries.length, valid=[], index=0;
          if(!pending){append(valid);return;}
          function verify(){
            if(!rail.isConnected||index>=entries.length)return;
            var entry=entries[index++];
            var movie=collection.kind==='movie';
            var path=collection.kind+'/'+entry.id+(movie&&collection.recent?'?append_to_response=release_dates':'');
            tmdb(path,function(failure,record){
              if(!failure&&record&&verified(record))valid.push(entry);
              if(--pending===0)append(valid);else verify();
            });
          }
          function verified(record){
            if(collection.runtime)return Number(record.runtime)>0&&record.runtime<90;
            var now=new Date(), before=new Date(now.getTime()-30*86400000);
            var newest=now.toISOString().slice(0,10), oldest=before.toISOString().slice(0,10);
            function inRange(date){
              return typeof date==='string'&&date.slice(0,10)>=oldest&&date.slice(0,10)<=newest;
            }
            if(!movieCollection())return record.last_episode_to_air&&inRange(record.last_episode_to_air.air_date);
            var region=pixaSetting('releaseRegion',pixaRegion());
            var releases=record.release_dates&&record.release_dates.results||[];
            return releases.some(function(country){
              return country.iso_3166_1===region&&(country.release_dates||[]).some(function(release){
                return [2,3,4,5,6].indexOf(release.type)>=0&&inRange(release.release_date);
              });
            });
          }
          function movieCollection(){return collection.kind==='movie';}
          verify();verify();verify();return;
        }
        append(entries);
        function append(rows){
          if(!rail.isConnected){busy=false;return;}
          var genres=tmdbGenreLists[collection.kind==='tv'?'series':'movie']||[];
          var cards=rows.map(function(row){
            var item=piTitle(row,collection.kind);
            if(collection.landscape&&row.backdrop_path)item.piBackdrop=tmdbImage(row.backdrop_path,'w780');
            item.genres=genres.filter(function(genre){return (row.genre_ids||[]).indexOf(genre.id)>=0;})
              .map(function(genre){return genre.name;});return item;
          });
          if(collection.recommend)cards=piRank(cards.filter(function(item){
            return !libraryItems.some(function(record){
              return (record._id===item.id||String(record.piTMDB)===piTMDBID(item))&&
                (pixaHiddenWatched(record)||piPreference(record)==='disliked');
            });
          }),libraryItems);
          cards.forEach(function(title){
            if(seen[piTMDBID(title)]||collection.neighbor&&
              (collection.neighbor.pixaLeadingIds||[]).indexOf(title.id)>=0)return;
            seen[piTMDBID(title)]=true;
            if(!rail.pixaLeadingIds)rail.pixaLeadingIds=[];
            if(rail.pixaLeadingIds.length<4)rail.pixaLeadingIds.push(title.id);
            rail.insertBefore(collection.landscape?discoveryCard(rail,title):piCard(rail,title),sentinel);
          });
          done=page>=Math.min(Number(data.total_pages)||1,500);page++;
          if(rail.pixaRestoreX){
            rail.scrollLeft=rail.pixaRestoreX;
            if(done||rail.scrollLeft>=rail.pixaRestoreX-1)rail.pixaRestoreX=0;
          }
          busy=false;status.hidden=Object.keys(seen).length>0;
          status.textContent=done?'No matching titles.':'Loading…';
          if(done){stop();if(status.hidden===false&&!options.expanded)rail.parentNode.hidden=true;}
          else if(rail.scrollWidth<=rail.clientWidth||options.expanded&&sentinel.getBoundingClientRect().top<innerHeight+150)
            setTimeout(load,0);
        }
      });
    }
    var observer=window.IntersectionObserver&&new IntersectionObserver(function(entries){
      if(entries[0].isIntersecting)load();
    },{root:options.expanded?null:rail,rootMargin:options.expanded?'160px 0px':'0px 160px'});
    if(observer)observer.observe(sentinel);
    rail.pixaResume=function(){
      if(!done&&observer){observer.unobserve(sentinel);observer.observe(sentinel);}
    };
    if(!options.expanded)rail.addEventListener('scroll',function(){
      if(rail.scrollWidth-rail.scrollLeft-rail.clientWidth<150&&retry.hidden)load();
    },{passive:true});
    lazy(rail,load);
  }
  var previousFill=piFill;
  piFill=function(rail,kind,path,recommend,curated,genre){
    if(el('homeCatalogs').contains(rail)&&tmdbKey()){
      remoteList(rail,{kind:kind,path:path,recommend:recommend,genre:genre},{expanded:false});
    }else previousFill(rail,kind,path,recommend,curated,genre);
  };
  function expand(collection){
    open(collection.name,collection.subtitle||'Catalogue from TMDB',function(parent){
      var gridHost=node('div','',parent);
      function render(filters){
        gridHost.textContent='';
        var grid=node('div','',gridHost);grid.className='pixaExpandedGrid';
        remoteList(grid,Object.assign({},collection,filters),{expanded:true});
      }
      if(/^discover\//.test(collection.path)){
        var form=node('form','',parent);parent.insertBefore(form,gridHost);
        form.className='pixaSmartFilters';
        function select(label,values){
          var holder=node('label',label,form), input=node('select','',holder);
          values.forEach(function(value){node('option',value[1],input).value=value[0];});
          return input;
        }
        function input(label,min,max){
          var holder=node('label',label,form), field=node('input','',holder);
          field.type='number';field.min=min;field.max=max;return field;
        }
        var movie=collection.kind==='movie', date=movie?'primary_release_date':'first_air_date';
        var genres=tmdbGenreLists[movie?'movie':'series']||[];
        var genre=select('Genre',[['','Any']].concat(genres.map(function(item){return [item.id,item.name];})));
        var sort=select('Sort by',[['','Default'],['popularity.desc','Popularity'],['vote_average.desc','Rating'],
          [date+'.desc','Release date'],[(movie?'original_title':'name')+'.asc','Title']]);
        var watch=select('Watch status',[['','Any'],['watched','Watched'],['unwatched','Unwatched'],['progress','In progress']]);
        var start=input('From year',1870,2100), end=input('To year',1870,2100), rating=input('Minimum rating',0,10);
        rating.step='.5';
        var maxRuntime=movie?input('Maximum runtime',1,1000):null;
        var apply=node('button','Apply filters',form);apply.type='submit';
        var reset=node('button','Reset',form);reset.type='reset';
        form.onreset=function(){render({});};
        form.onsubmit=function(event){
          event.preventDefault();
          var base=collection.path.split('?'), params=new URLSearchParams(base[1]||'');
          if(genre.value){
            var current=params.get('with_genres');
            params.set('with_genres',current?current+','+genre.value:genre.value);
          }
          if(sort.value)params.set('sort_by',sort.value);
          if(start.value){
            var from=start.value+'-01-01', originalStart=params.get(date+'.gte');
            params.set(date+'.gte',originalStart&&originalStart>from?originalStart:from);
          }
          if(end.value){
            var to=end.value+'-12-31', originalEnd=params.get(date+'.lte');
            params.set(date+'.lte',originalEnd&&originalEnd<to?originalEnd:to);
          }
          if(rating.value)params.set('vote_average.gte',Math.max(Number(params.get('vote_average.gte'))||0,Number(rating.value)));
          if(maxRuntime&&maxRuntime.value)params.set('with_runtime.lte',Math.min(Number(params.get('with_runtime.lte'))||Infinity,Number(maxRuntime.value)));
          render({path:base[0]+'?'+params.toString(),watch:watch.value});
        };
      }
      render({});
    });
  }
  function catalogueRow(root,collection,action){
    var rail=piRail(root,collection.name);
    if(action)piButton(rail.parentNode.querySelector('h2'),'See All',action);
    if(collection.recommend)collection.neighbor=root.pixaLastRecommendation;
    root.pixaLastRecommendation=collection.recommend?rail:null;
    remoteList(rail,collection,{expanded:false});
  }
  function provider(entry,network){
    var subtitle=network?'Original television network · TMDB':'';
    open(entry.name,subtitle,function(parent){
      if(!network){
        var attribution=quiet(parent,'Catalogue data: TMDB and JustWatch');
        attribution.classList.add('pixaProviderAttribution');
      }
      var selection=node('div','',parent);selection.className='pixaTabs';
      var rows=[];
      if(!network)browseCards(parent,'movie',false,entry);
      if(!network)[['all','All'],['movie','Movies'],['tv','TV Shows']].forEach(function(choice){
        var tab=piButton(selection,choice[1],function(){
          Array.prototype.forEach.call(selection.children,function(button){button.setAttribute('aria-pressed',String(button===tab));});
          rows.forEach(function(row){row.panel.hidden=choice[0]!=='all'&&row.kind!==choice[0];});
        });
        tab.setAttribute('aria-pressed',String(choice[0]==='all'));
      });
      (network?['tv']:['movie','tv']).forEach(function(kind){
        var group=node('div','',parent);rows.push({panel:group,kind:kind});
        [
          ['Popular','popularity.desc',''],
          [kind==='movie'?'Recently Released':'Recently Aired','popularity.desc','recent'],
          ['Top Rated','vote_average.desc','&vote_count.gte=100'],
          ['Recommended for You','popularity.desc',''],
        ].concat(rotatingCollections(kind,Number(entry.id)||0,3).map(function(spec){
          return [spec.name,'popularity.desc',spec.filter,spec.genre,spec.runtime,spec.recommend];
        })).forEach(function(spec){
          var path=primaryEntry(entry,network,kind,spec[1]), suffix=kind==='movie'?'Movies':'TV Shows';
          if(spec[2]==='recent'){
            var today=new Date(), previous=new Date(today.getTime()-30*86400000);
            var field=kind==='movie'?'primary_release_date':'air_date';
            path+='&'+field+'.gte='+previous.toISOString().slice(0,10)+'&'+field+'.lte='+today.toISOString().slice(0,10);
          }else path+=spec[2];
          catalogueRow(group,{name:spec[0]+' · '+suffix,kind:kind,path:path,subtitle:subtitle,genre:spec[0]==='Documentaries'?99:spec[0]==='Comedy'?35:null,recent:spec[2]==='recent',runtime:spec[4],recommend:spec[0]==='Recommended for You'||spec[5]});
        });
      });
    });
  }
  pixaOpenHub=function(entry,network){
    if(entry.rule)expand({name:entry.name,kind:entry.rule[1],path:'discover/'+entry.rule[1]+'?'+entry.rule[2]});
    else provider(entry,network);
  };
  function providerTiles(root,rows,includeNetworks){
    var services=pixaSelectedProviders(rows);
    if(!services.length&&!includeNetworks)return;
    var rail=piRail(root,'Streaming Services');rail.classList.add('pixaProviders');
    services.forEach(function(entry){
      var tile=piButton(rail,entry.name,function(){provider(entry,false);});
      tile.className='pixaProviderTile';
      tile.setAttribute('aria-label',entry.name);
      tile.title=entry.name;
      if(/^\/[A-Za-z0-9_.-]+$/.test(entry.logo||'')){
        var fallback=tile.firstChild, logo=node('img','',tile);
        logo.alt='';logo.loading='lazy';
        logo.addEventListener('load',function(){if(fallback.parentNode===tile)fallback.remove();});
        logo.addEventListener('error',function(){logo.remove();});
        logo.src=tmdbImage(entry.logo,'w154');
      }
    });
    if(!services.length)rail.parentNode.hidden=true;
  }
  var general=[
    ['Popular Movies','movie','discover/movie?sort_by=popularity.desc'],
    ['Top Rated Movies','movie','discover/movie?sort_by=vote_average.desc&vote_count.gte=300'],
    ['Popular TV Shows','tv','discover/tv?sort_by=popularity.desc'],
    ['Top Rated TV Shows','tv','discover/tv?sort_by=vote_average.desc&vote_count.gte=200'],
    ['Recently Released Movies','movie',piRecently('movie')],
    ['Recently Aired TV Shows','tv',piRecently('tv')]
  ];
  var baseHighlights=loadDiscoverHighlights;
  loadDiscoverHighlights=function(){
    baseHighlights();
    if(!tmdbKey())return;
    var key=[pixaRegion(),pixaPolicy().languages.join(','),pixaPolicy().unknown].join('|');
    var prior=el('pixaGeneralHighlights');
    if(prior&&prior.dataset.key===key)return;
    if(prior)prior.remove();
    var generalRows=node('div','',highlights);generalRows.id='pixaGeneralHighlights';generalRows.dataset.key=key;
    [el('discoverRecommendedMovies'),el('discoverRecommendedTV')].forEach(function(section){section.classList.add('pixaDiscard');});
    highlights.insertBefore(generalRows,el('discoverTrailers'));
    general.concat([['Trending Movies','movie','trending/movie/week'],['Trending TV Shows','tv','trending/tv/week']]).forEach(function(config){
      catalogueRow(generalRows,{name:config[0],kind:config[1],recent:config[0].indexOf('Recently')===0,path:config[0].indexOf('Recently')===0?piRecently(config[1]):config[2]});
    });
  };
  function rotatingCollections(kind,seed,limit){
    return pixaIntelligent.rotation(kind,Date.now(),seed,limit);
  }
  function recommended(row,kind,policy){
    if(!row.id||row.adult||!pixaDiscovery.eligible(row.original_language,policy.languages,policy.unknown))return false;
    var id='tmdb:'+kind+':'+row.id, date=row.release_date||row.first_air_date;
    return !!date&&date<=new Date().toISOString().slice(0,10)&&
      !pixaSetting('dismissed:'+id,false)&&!pref('piDismissed',{})[id]&&
      !(row.genre_ids||[]).some(function(genre){return policy.excludedGenres.indexOf(String(genre))>=0;})&&
      !libraryItems.some(function(record){
        return piKind(record)===kind&&(record._id===id||String(record.piTMDB)===String(row.id))&&
          (pixaHiddenWatched(record)||piPreference(record)==='disliked');
      });
  }
  function rankRows(rows,kind){
    var genres=tmdbGenreLists[kind==='tv'?'series':'movie']||[];
    return piRank(rows.map(function(row){
      var title=piTitle(row,kind);
      title.genres=genres.filter(function(genre){return (row.genre_ids||[]).indexOf(genre.id)>=0;})
        .map(function(genre){return genre.name;});
      title.piBackdrop=row.backdrop_path&&tmdbImage(row.backdrop_path,'w780');
      return title;
    }),libraryItems);
  }
  function picks(root){
    if(!tmdbKey())return;
    var rail=piRail(root,'Picks of the Day'), status=quiet(rail.parentNode,'Loading picks…');
    var policy=pixaPolicy();
    function load(){
      var rows={},remaining=2,failed=false;
      status.textContent='Loading picks…';
      ['movie','tv'].forEach(function(kind){
        var path='discover/'+kind+'?sort_by=vote_average.desc&vote_count.gte=200&include_adult=false';
        if(policy.languages.length===1&&!policy.unknown)path+='&with_original_language='+policy.languages[0];
        piCollectionFetch(path,function(error,data){
          if(!rail.isConnected)return;
          failed=failed||!!error;
          rows[kind]=rankRows((data&&data.results||[]).filter(function(row){return recommended(row,kind,policy);}),kind);
          if(--remaining)return;
          var selection=pixaIntelligent.picks(rows.movie,rows.tv,Date.now());
          selection.forEach(function(title){discoveryCard(rail,title);});
          var featured=selection.filter(function(title){return title.piBackdrop;})[0];
          if(featured){
            renderFeatured(Object.assign({},featured,{poster:featured.piBackdrop}),Math.floor(Date.now()/86400000)+'-'+featured.id);
          }
          status.hidden=selection.length>0;
          if(!selection.length){
            status.textContent=failed?'Could not load picks.':'No eligible picks today.';
            if(failed)piButton(status,'Retry',function(){load();});
          }
        });
      });
    }
    lazy(rail,load);
  }
  var activeQuickActions=null;
  window.addEventListener('scroll',function(){
    if(activeQuickActions){activeQuickActions.remove();activeQuickActions=null;}
  },true);
  function discoveryCard(rail,title){
    var card=piCard(rail,title,'recommend'), frame=card.querySelector('.piArtFrame');
    card.classList.add('pixaDiscoveryCard');
    if(title.piBackdrop){
      var image=frame.querySelector('img');
      // Retain the normal poster if the backdrop cannot be decoded.
      var backdrop=node('img','',frame);backdrop.alt='';backdrop.loading='lazy';
      backdrop.className='pixaBackdrop';backdrop.addEventListener('load',function(){backdrop.classList.add('piArtReady');image.hidden=true;});
      backdrop.addEventListener('error',function(){backdrop.remove();});
      backdrop.src=title.piBackdrop;
    }
    node('span',title.name,card).className='pixaDiscoveryLabel';
    card.addEventListener('pointerenter',function(){
      if(!window.matchMedia('(hover: hover)').matches)return;
      schedule();
    });
    card.addEventListener('focus',schedule);
    function schedule(){
      clearTimeout(card.pixaHoverTimer);
      card.pixaHoverTimer=setTimeout(function(){
        if(!card.isConnected)return;
        if(activeQuickActions)activeQuickActions.remove();
        var panel=node('div','',document.body);activeQuickActions=panel;
        panel.className='pixaQuickActions';
        panel.setAttribute('aria-label',title.name+' quick actions');
        node('strong',title.name,panel);
        piButton(panel,'More information',function(){close();detail(Object.assign({},title));});
        piButton(panel,'Add to or remove from Library',function(){save('membership');});
        piButton(panel,'Toggle like',function(){save('like');});
        var bounds=card.getBoundingClientRect();
        panel.style.left=Math.max(8,Math.min(bounds.left,innerWidth-panel.offsetWidth-8))+'px';
        panel.style.top=Math.max(8,Math.min(bounds.bottom-8,innerHeight-panel.offsetHeight-8))+'px';
        panel.addEventListener('pointerenter',function(){clearTimeout(card.pixaHoverTimer);});
        panel.addEventListener('pointerleave',delayClose);
        panel.addEventListener('focusout',function(event){if(!panel.contains(event.relatedTarget))delayClose();});
        panel.addEventListener('keydown',function(event){if(event.key==='Escape'){close();card.focus();}});
      },450);
    }
    function close(){
      clearTimeout(card.pixaHoverTimer);
      if(activeQuickActions){activeQuickActions.remove();activeQuickActions=null;}
    }
    function delayClose(){clearTimeout(card.pixaHoverTimer);card.pixaHoverTimer=setTimeout(close,180);}
    card.addEventListener('pointerleave',delayClose);
    card.addEventListener('blur',function(event){
      if(!activeQuickActions||!activeQuickActions.contains(event.relatedTarget))delayClose();
    });
    card.addEventListener('keydown',function(event){
      if(event.key==='ArrowDown'&&activeQuickActions){event.preventDefault();activeQuickActions.querySelector('button').focus();}
    });
    function save(action){
      close();
      var kind=piKind(title), id=piTMDBID(title);
      tmdb(kind+'/'+id+'/external_ids',function(error,record){
        if(error||!record||!/^tt\d+$/.test(record.imdb_id||'')){piToast('Title identity is unavailable.');return;}
        var media=Object.assign({},title,{id:record.imdb_id});
        piUpdateTitle(media,{tmdbId:id,genres:title.genres,piOriginalLanguage:title.piOriginalLanguage},function(row,now){
          if(action==='membership'){
            row.removed=!row.removed&&!row.temp;row.temp=false;row.piMembershipAt=now;
          }else{
            row.piLiked=piPreference(row)!=='liked';row.piPreference=row.piLiked?'liked':'neutral';
            row.piPreferenceAt=now;row.piLikedAt=row.piLiked?now:'';
          }
        },function(failure){piToast(failure?'Could not save the change.':'Saved');});
      });
    }
    return card;
  }
  function activityRows(root,kind){
    var policy=pixaPolicy(), used=Object.create(null);
    [['Because You Watched ',function(row){return !!historyDate(row);}],
     ['Because You Liked ',function(row){return piPreference(row)==='liked';}],
     ['Because You Added ',function(row){return !row.removed&&!row.temp; }]].forEach(function(spec,index){
      var seed=libraryItems.filter(function(row){
        return row.name&&!used[row._id]&&(!kind||piKind(row)===kind)&&pixaSeedWeight(row,policy)>0&&spec[1](row);
      }).sort(function(a,b){return String(b._mtime||'').localeCompare(String(a._mtime||''));})[0];
      if(!seed)return;
      used[seed._id]=true;
      var name=spec[0]+seed.name+(index===2?' to Your List':'');
      var target=kind||piKind(seed);
      var rail=piRail(root,name);
      lazy(rail,function(){
        tmdbFind({id:seed._id,type:seed.type},function(error,record){
          if(!rail.isConnected)return;
          if(error||!record||!record.id){rail.parentNode.hidden=true;return;}
          remoteList(rail,{name:name,kind:target,path:target+'/'+record.id+'/recommendations',recommend:true,landscape:true},{expanded:false});
        });
      });
    });
  }
  function browseCards(root,kind,decades,service){
    var genreList=tmdbGenreLists[kind==='movie'?'movie':'series']||[];
    var field=kind==='movie'?'primary_release_date':'first_air_date';
    var specs=decades?[1970,1980,1990,2000,2010,2020].map(function(year){
      return [year===1970?'Classics before 1980':year+'–'+(year+9),
        (year===1970?'':field+'.gte='+year+'-01-01&')+field+'.lte='+(year+9)+'-12-31'];
    }):genreList.map(function(genre){return [genre.name,'with_genres='+genre.id];});
    if(!specs.length)return;
    var rail=piRail(root,decades?'Browse by Decade'+(kind==='tv'?' · TV Shows':''):kind==='movie'?'Browse Movie Genres':'Browse TV Show Genres');
    var used=Object.create(null),policy=pixaPolicy();
    specs.forEach(function(spec){
      var base=service?primaryEntry(service,false,kind,'popularity.desc'):'discover/'+kind+'?sort_by=popularity.desc';
      var collection={name:spec[0],kind:kind,path:base+'&'+spec[1]};
      var button=piButton(rail,spec[0],function(){expand(collection);});
      button.className='pixaCategoryCard';
      var observer=new IntersectionObserver(function(entries){
        if(!entries[0].isIntersecting)return;
        observer.disconnect();
        var path=collection.path+(policy.languages.length===1&&!policy.unknown?'&with_original_language='+policy.languages[0]:'');
        piCollectionFetch(path,function(error,data){
          if(error||!button.isConnected)return;
          var rows=(data&&data.results||[]).filter(function(row){
            return !row.adult&&pixaDiscovery.eligible(row.original_language,policy.languages,policy.unknown);
          });
          var row=pixaIntelligent.artwork(rows,Math.floor(Date.now()/86400000),kind+spec[0],used);
          if(row){
            used[row.backdrop_path]=true;
            var image=node('img','',button);image.alt='';image.loading='lazy';
            image.addEventListener('error',function(){image.remove();});
            image.src=tmdbImage(row.backdrop_path,'w780');
          }
        });
      });
      observer.observe(button);
    });
  }
  function franchiseCards(parent){
    var entries=[[1241,'Harry Potter'],[645,'James Bond'],[87359,'Mission: Impossible'],
      [328,'Jurassic Park'],[119,'The Lord of the Rings'],[10,'Star Wars']];
    var rail=piRail(parent,'Franchise Collections');
    entries.forEach(function(entry){
      var card=piButton(rail,entry[1],function(){
        open(entry[1],'Official TMDB movie collection',function(destination){
          var status=quiet(destination,'Loading collection…');
          tmdb('collection/'+entry[0],function(error,record){
            if(!destination.isConnected||!status.isConnected)return;
            if(error||!record||!Array.isArray(record.parts)){status.textContent='Could not load this franchise.';return;}
            var parts=record.parts.slice().sort(function(a,b){
              return (a.release_date||'9999').localeCompare(b.release_date||'9999');
            });
            var watched=function(part){
              return libraryItems.some(function(item){
                return item.type==='movie'&&String(item.piTMDB||piTMDBID({id:item._id}))===String(part.id)&&piIsWatched(item);
              });
            };
            status.textContent=parts.filter(watched).length+' of '+parts.length+' watched';
            if(record.overview)quiet(destination,record.overview);
            var next=parts.filter(function(part){return !watched(part);})[0];
            if(next)piButton(destination,'Next: '+next.title,function(){detail(piTitle(next,'movie'));});
            var films=piRail(destination,'Movies in release order');
            parts.forEach(function(part){
              var title=piTitle(part,'movie'), poster=piCard(films,title);
              if(watched(part)){
                node('span','Watched',poster).className='pixaWatchedBadge';
                poster.setAttribute('aria-label',title.name+', watched');
              }
            });
          });
        });
      });
      card.className='pixaCategoryCard';
      lazy(card,function(){
        tmdb('collection/'+entry[0],function(error,record){
          if(error||!card.isConnected)return;
          var row=pixaIntelligent.artwork(record&&record.parts||[],Math.floor(Date.now()/86400000),entry[1],{});
          var path=row&&row.backdrop_path||record&&record.backdrop_path;
          if(path){
            var artwork=node('img','',card);artwork.alt='';artwork.loading='lazy';
            artwork.addEventListener('error',function(){artwork.remove();});
            artwork.src=tmdbImage(path,'w780');
          }
        });
      });
    });
  }
  function recentEpisodes(root){
    var rail=piRail(root,'Recently Aired Episodes'), status=quiet(rail.parentNode,'Loading episodes…');
    var policy=pixaPolicy();
    lazy(rail,function(){
      var path=piRecently('tv');
      if(policy.languages.length===1&&!policy.unknown)path+='&with_original_language='+policy.languages[0];
      piCollectionFetch(path,function(error,data){
        if(!rail.isConnected)return;
        if(error){status.textContent='Could not load recent episodes.';return;}
        var series=(data&&data.results||[]).filter(function(row){
          return !row.adult&&pixaDiscovery.eligible(row.original_language,policy.languages,policy.unknown);
        }).slice(0,8), index=0, active=0;
        if(!series.length){rail.parentNode.hidden=true;return;}
        function next(){
          if(!rail.isConnected)return;
          while(index<series.length&&active<2){
            active++;fetchEpisode(series[index++]);
          }
          if(!active){status.hidden=true;if(!rail.children.length)rail.parentNode.hidden=true;}
        }
        function fetchEpisode(row){
          tmdb('tv/'+row.id+'?append_to_response=external_ids',function(failure,metadata){
            active--;
            if(!rail.isConnected)return;
            var episode=metadata&&metadata.last_episode_to_air;
            var today=new Date(), start=new Date(today.getTime()-30*86400000).toISOString().slice(0,10);
            var imdb=metadata&&metadata.external_ids&&metadata.external_ids.imdb_id;
            if(!failure&&episode&&/^tt\d+$/.test(imdb||'')&&episode.season_number>0&&episode.episode_number>0&&
                episode.air_date>=start&&episode.air_date<=today.toISOString().slice(0,10)){
              var video=imdb+':'+episode.season_number+':'+episode.episode_number;
              var title=piTitle(row,'tv');title.id=imdb;title.resumeVideo=video;
              var label=(row.name||row.title)+' · '+(episode.name||'Episode')+' · S'+episode.season_number+' E'+episode.episode_number;
              var card=piButton(rail,label,function(){detail(Object.assign({},title));});
              card.className='pixaCategoryCard';
              var image=episode.still_path||row.backdrop_path;
              if(image){
                var artwork=node('img','',card);artwork.alt='';artwork.loading='lazy';
                artwork.src=tmdbImage(image,'w780');
                artwork.addEventListener('error',function(){artwork.remove();});
              }
              var personal=libraryItems.filter(function(item){return item._id===imdb;})[0];
              if(personal&&personal.piEpisodes&&personal.piEpisodes[video]===true)
                node('span','Watched',card).className='pixaWatchedBadge';
              else if(personal&&personal.state&&personal.state.video_id===video&&personal.state.timeOffset>0)
                node('span','In Progress',card).className='pixaWatchedBadge';
              if(Number(episode.runtime)>0)card.title=episode.runtime+' min';
            }
            next();
          });
        }
        next();
      });
    });
  }
  function personalPage(kind){
    var key=kind+'|'+JSON.stringify(pixaSettings())+'|'+Math.floor(Date.now()/86400000)+'|'+
      libraryItems.map(function(item){return [item._id,item._mtime,item.piOriginalLanguage||pixaLanguageCache()[item._id]].join(':');}).join(',');
    if(mediaPage.dataset.key===key)return;
    mediaPage.dataset.key=key;mediaPage.textContent='';
    if(!tmdbKey()){quiet(mediaPage,'Add a TMDB API key in Settings to browse.');return;}
    catalogueRow(mediaPage,{name:kind==='movie'?'Movies Picked for You':'Shows Picked for You',kind:kind,
      path:'discover/'+kind+'?sort_by=popularity.desc',recommend:true,landscape:true});
    activityRows(mediaPage,kind);
    rotatingCollections(kind,'personal',4).forEach(function(rule){
      rule.path='discover/'+kind+'?sort_by=popularity.desc'+rule.filter;
      rule.landscape=true;
      catalogueRow(mediaPage,rule);
    });
    browseCards(mediaPage,kind,false);browseCards(mediaPage,kind,true);
    if(kind==='tv')recentEpisodes(mediaPage);
  }

  function historyDate(record){
    var state=record.state||{}, date=piViewingDate(record);
    var events=(record.piHistory||[]).filter(function(event){
      return record.type==='movie'?event.video===record._id:
        event.video.indexOf(record._id+':')===0&&/:\d+:\d+$/.test(event.video);
    });
    if(record.type==='series'&&!record.piWatched&&!state.timesWatched&&!state.flaggedWatched&&
      !Object.keys(record.piEpisodes||{}).some(function(id){return record.piEpisodes[id]===true;}))date='';
    events.forEach(function(event){if(piDate(event.at)>date)date=piDate(event.at);});
    if(date)return date;
    var completed=record.type==='movie'?piIsWatched(record):(
      Number(state.timesWatched)>0||Number(state.flaggedWatched)>0||
      Object.keys(record.piEpisodes||{}).some(function(id){return record.piEpisodes[id]===true;}));
    return completed?'0000-00-00':'';
  }
  function watchedShelf(root,name,kind){
    var ids=Object.create(null),records=[];
    libraryItems.forEach(function(record){
      if(record.type!==kind)return;
      var at=historyDate(record), key=record.piTMDB?'tmdb:'+record.piTMDB:record._id;
      if(at&&(!ids[key]||ids[key].at<at))ids[key]={record:record,at:at};
    });
    Object.keys(ids).forEach(function(key){records.push(ids[key]);});
    records.sort(function(a,b){return b.at.localeCompare(a.at);});
    if(!records.length)return;
    var rail=piRail(root,name), offset=0;
    function append(){
      records.slice(offset,offset+18).forEach(function(item){
        var row=item.record;piCard(rail,Object.assign({},row,{id:row._id,quickResume:false}));
      });
      offset+=18;
      if(rail.pixaRestoreX){
        rail.scrollLeft=rail.pixaRestoreX;
        if(offset>=records.length||rail.scrollLeft>=rail.pixaRestoreX-1)rail.pixaRestoreX=0;
      }
    }
    lazy(rail,append);
    rail.addEventListener('scroll',function(){
      if(offset<records.length&&rail.scrollWidth-rail.scrollLeft-rail.clientWidth<220)append();
    },{passive:true});
  }
  buildHome=function(){
    if(liteNativeIsolating()){liteHomeBuildPending=true;return;}
    liteHomeBuildPending=false;
    ['homeWatchHistory','watchlistHome'].forEach(function(id){el(id).hidden=true;});
    var content=el('homeCatalogs');
    var policy=pixaPolicy(), known=pixaLanguageCache();
    var equivalent=JSON.stringify([tmdbKey(),pixaSettings(),policy.languages,policy.unknown,
      pref('piDismissed',{}),pref('piGenres',''),pref('hideCompleted',true),Math.floor(Date.now()/86400000),
      libraryItems.map(function(row){
        return [row._id,row._mtime,pixaDiscovery.eligible(row.piOriginalLanguage||known[row._id],policy.languages,policy.unknown)];
      })]);
    if(equivalent===homeSignature&&content.children.length)return;
    homeSignature=equivalent;
    Array.prototype.forEach.call(content.querySelectorAll('[data-shelf]'),function(shelf){
      var rail=shelf.querySelector('.shelfRow');
      if(rail)homeOffsets[shelf.dataset.shelf]=rail.scrollLeft||rail.pixaRestoreX||0;
    });
    content.textContent='';
    var fragment=node('div','',content), tasks={
      'Picks of the Day':picks,
      'Your Next Watch':function(root){
        if(!tmdbKey())return;
        ['movie','tv'].forEach(function(kind){
          catalogueRow(root,{name:kind==='movie'?'Your Next Watch · Movies':'Your Next Watch · TV Shows',
            kind:kind,path:'discover/'+kind+'?sort_by=popularity.desc',recommend:true,landscape:true});
        });
      },
      'Streaming Services':function(root){pixaProviders(function(rows){if(root.isConnected)providerTiles(root,rows,false);});},
      'Personalised Collections':function(root){if(tmdbKey())activityRows(root);},
      'Browse Genres':function(root){if(tmdbKey()){browseCards(root,'movie',false);browseCards(root,'tv',false);}},
      'Dynamic personalised collections':function(root){
        if(!tmdbKey()||!pixaSetting('homeCollections',true))return;
        ['movie','tv'].forEach(function(kind){
          rotatingCollections(kind,'home',4).forEach(function(entry){
            entry.path='discover/'+kind+'?sort_by=popularity.desc'+entry.filter;
            entry.landscape=true;catalogueRow(root,entry);
          });
        });
      },
      'Browse by Decade':function(root){if(tmdbKey()){browseCards(root,'movie',true);browseCards(root,'tv',true);}},
      'Seasonal Spotlights':function(root){
        if(tmdbKey()&&pixaSetting('seasonalSpotlights',true))piSeasonalCollections(new Date()).forEach(function(entry){
          catalogueRow(root,entry);
        });
      },
      'Watched Movies':function(root){watchedShelf(root,'Watched Movies','movie');},
      'Watched TV Shows':function(root){watchedShelf(root,'Watched TV Shows','series');}
    };
    var defaults=Object.keys(tasks);
    var custom=pixaSetting('macIntelligentHomeOrder',[]);
    var order=['Picks of the Day'].concat(custom,defaults).filter(function(name,index,all){
      return tasks[name]&&all.indexOf(name)===index;
    });
    var hidden=pixaSetting('homeHidden',[]);
    order.forEach(function(name){
      if(hidden.indexOf(name)>=0)return;
      tasks[name](node('div','',fragment));
    });
  };
  function categories(){
    var policy=pixaPolicy(), week=Math.floor(Date.now()/604800000);
    var key=[week,pixaRegion(),JSON.stringify(pixaSettings()),policy.languages.join(','),
      libraryItems.map(function(row){return row._mtime;}).join(',')].join('|');
    if(categoryKey===key)return;
    categoryKey=key;categoryRows.textContent='';
    if(!tmdbKey()){quiet(categoryRows,'Add a TMDB API key in Settings to browse collections.');return;}
    var status=quiet(categoryRows,'Loading collections…');
    var rules=[
      ['Critically Acclaimed Thrillers','movie','with_genres=53&vote_average.gte=7&vote_count.gte=250'],
      ['Science Fiction Essentials','movie','with_genres=878&vote_count.gte=300'],
      ['British Crime and Mystery','tv','with_origin_country=GB&with_genres=80,9648'],
      ['Movies Under 90 Minutes','movie','with_runtime.lte=89&vote_count.gte=100'],
      ['Documentaries','tv','with_genres=99&vote_count.gte=50'],
      ['Hollywood Classics','movie','with_origin_country=US&primary_release_date.lte=1979-12-31']
    ];
    var offset=week%rules.length;
    var curated=piPersonalCollections().concat(piSeasonalCollections(new Date()),rules.slice(offset).concat(rules.slice(0,offset)).map(function(rule){
      return {name:rule[0],kind:rule[1],path:'discover/'+rule[1]+'?sort_by=popularity.desc&'+rule[2],runtime:rule[0]==='Movies Under 90 Minutes'};
    }),piTrendingDefinitions);
    pixaProviders(function(rows){
      if(categoryKey!==key)return;
      status.remove();
      providerTiles(categoryRows,rows,true);
      browseCards(categoryRows,'movie',false);browseCards(categoryRows,'tv',false);
      browseCards(categoryRows,'movie',true);browseCards(categoryRows,'tv',true);
      franchiseCards(categoryRows);
      recentEpisodes(categoryRows);
      var filters=piRail(categoryRows,'Smart Filters');
      [['movie','Filter Movies'],['tv','Filter TV Shows']].forEach(function(entry){
        var card=piButton(filters,entry[1],function(){expand({name:entry[1],kind:entry[0],path:'discover/'+entry[0]+'?sort_by=popularity.desc'});});
        card.className='pixaCategoryCard';
      });
      curated.forEach(function(collection){catalogueRow(categoryRows,collection);});
      pixaNetworks.filter(function(entry){return pixaSetting('networks',[]).indexOf(entry.id)>=0;}).forEach(function(entry){
        catalogueRow(categoryRows,{name:entry.name,kind:'tv',path:primaryEntry(entry,true,'tv','popularity.desc')},
          function(){provider(entry,true);});
      });
    });
  }
  var decorate=piDecorateDetail;
  piDecorateDetail=function(media,meta,preview){
    decorate(media,meta,preview);
    var panel=preview.querySelector('.pixaRecommendationControls');
    if(panel)panel.remove();
  };
  var homeSections=['Picks of the Day','Your Next Watch','Streaming Services','Personalised Collections',
    'Browse Genres','Dynamic personalised collections','Browse by Decade','Seasonal Spotlights','Watched Movies','Watched TV Shows'];
  pixaRenderHomeSettings=function(){
    var order=['Picks of the Day'].concat(pixaSetting('macIntelligentHomeOrder',[]),homeSections).filter(function(name,index,all){
      return homeSections.indexOf(name)>=0&&all.indexOf(name)===index;
    });
    pixaHomeSettings.textContent='';
    node('h4','Mac Home sections',pixaHomeSettings);
    order.forEach(function(name,index){
      var row=node('div','',pixaHomeSettings);
      pixaCheck(row,name,pixaSetting('homeHidden',[]).indexOf(name)<0,function(visible){
        var hidden=pixaSetting('homeHidden',[]).filter(function(item){return item!==name;});
        if(!visible)hidden.push(name);
        pixaSet('homeHidden',hidden);pixaRenderHomeSettings();
      });
      if(!index)return;
      [-1,1].forEach(function(delta){
        var target=index+delta;
        if(target<1||target>=order.length)return;
        piButton(row,delta<0?'Move up':'Move down',function(){
          order[index]=order[target];order[target]=name;
          pixaSet('macIntelligentHomeOrder',order);pixaRenderHomeSettings();
        });
      });
    });
    piButton(pixaHomeSettings,'Restore default Mac Home',function(){
      pixaSet('macIntelligentHomeOrder',[],false);
      pixaSet('homeHidden',pixaSetting('homeHidden',[]).filter(function(name){return homeSections.indexOf(name)<0;}));
      pixaRenderHomeSettings();
    });
  };
  pixaRenderHomeSettings();
  var configuredPolicy=pixaPolicy;
  pixaPolicy=function(){
    var policy=configuredPolicy();
    ['useHistory','useLikes','useLibrary','useProgress'].forEach(function(key){
      policy[key]=pixaSetting(key,true);
    });
    return policy;
  };
  [['useHistory','Use watch history'],['useLikes','Use liked titles'],
   ['useLibrary','Use library additions'],['useProgress','Use meaningful playback progress']].forEach(function(entry){
    pixaCheck(pixaContent,entry[1],pixaSetting(entry[0],true),function(value){pixaSet(entry[0],value);});
  });
  pixaCheck(pixaContent,'Show seasonal spotlights',pixaSetting('seasonalSpotlights',true),function(value){
    pixaSet('seasonalSpotlights',value);
  });
  var oldInvalidate=pixaInvalidateDiscovery;
  pixaInvalidateDiscovery=function(){oldInvalidate();categoryKey='';if(!catalog.hidden&&!discover.hidden)categories();};
  window.pixaMacPresentation={open:open,expand:expand,putHeading:putHeading,lazy:lazy};
})();
