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
  function dashboard(next,restore){
    destination.hidden=true;tabs.hidden=false;mode=next;discover.classList.remove('pixaBrowsingDestination');
    catalog.hidden=next!=='categories';highlights.hidden=next!=='highlights';
    el('discoverCatalogButton').setAttribute('aria-pressed',String(!catalog.hidden));
    el('discoverHighlightsButton').setAttribute('aria-pressed',String(!highlights.hidden));
    if(!catalog.hidden)categories();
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
    catalog.hidden=true;highlights.hidden=true;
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
            (!collection.recommend||(!pixaSetting('dismissed:tmdb:'+collection.kind+':'+row.id,false)&&
             !pref('piDismissed',{})['tmdb:'+collection.kind+':'+row.id]&&
             !(row.genre_ids||[]).some(function(id){return policy.excludedGenres.indexOf(String(id))>=0;})&&
             (row.release_date||row.first_air_date||'')<=new Date().toISOString().slice(0,10)));
        });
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
            item.genres=genres.filter(function(genre){return (row.genre_ids||[]).indexOf(genre.id)>=0;})
              .map(function(genre){return genre.name;});return item;
          });
          if(collection.recommend)cards=piRank(cards.filter(function(item){
            return !libraryItems.some(function(record){
              return (record._id===item.id||String(record.piTMDB)===piTMDBID(item))&&
                (pixaHiddenWatched(record)||piPreference(record)==='disliked');
            });
          }),libraryItems.filter(function(row){return piKind(row)===collection.kind;}));
          cards.forEach(function(title){
            if(seen[piTMDBID(title)]||collection.neighbor&&
              (collection.neighbor.pixaLeadingIds||[]).indexOf(title.id)>=0)return;
            seen[piTMDBID(title)]=true;
            if(!rail.pixaLeadingIds)rail.pixaLeadingIds=[];
            if(rail.pixaLeadingIds.length<4)rail.pixaLeadingIds.push(title.id);
            rail.insertBefore(piCard(rail,title),sentinel);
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
      var grid=node('div','',parent);grid.className='pixaExpandedGrid';
      remoteList(grid,collection,{expanded:true});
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
          catalogueRow(group,{name:spec[0]+' · '+suffix,kind:kind,path:path,subtitle:subtitle,genre:spec[0]==='Documentaries'?99:spec[0]==='Comedy'?35:null,recent:spec[2]==='recent',recommend:spec[0]==='Recommended for You'});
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
    general.forEach(function(config){
      catalogueRow(generalRows,{name:config[0],kind:config[1],recent:config[0].indexOf('Recently')===0,path:config[0].indexOf('Recently')===0?piRecently(config[1]):config[2]});
    });
  };
  function rotatingCollections(kind,seed,limit){
    var rules=kind==='movie'?
      [['Feel-Good Movies',35],['Critically Acclaimed Dramas',18,'&vote_average.gte=7&vote_count.gte=250'],
       ['Science Fiction Essentials',878],['Movies Under 90 Minutes',0,'&with_runtime.lte=89',true],
       ['Gripping Thrillers',53],['Family Movie Night',10751],['Animated Adventures',16]]:
      [['Comfort TV Shows',35],['Crime and Mystery',80],['Binge-Worthy Dramas',18,'&vote_average.gte=7&vote_count.gte=100'],
       ['Science Fiction and Fantasy',10765],['Documentaries',99]];
    var week=Math.floor(Date.now()/604800000);
    var first=(week+seed)%rules.length;
    var selected=rules.slice(first).concat(rules.slice(0,first)).slice(0,limit).map(function(rule){
      return {name:rule[0],kind:kind,genre:rule[1],runtime:rule[3],recommend:true,
        filter:(rule[1]?'&with_genres='+rule[1]:'')+(rule[2]||'')+'&vote_count.gte=40'};
    });
    var personal=piPersonalCollections().filter(function(item){return item.kind===kind;})[0];
    if(seed&&personal&&/with_genres=(\d+)/.test(personal.path)){
      var genre=Number(/with_genres=(\d+)/.exec(personal.path)[1]);
      selected.unshift({name:personal.name,kind:kind,genre:genre,recommend:true,filter:'&with_genres='+genre});
    }
    return selected;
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
    ['featuredHome','homeWatchHistory','watchlistHome'].forEach(function(id){el(id).hidden=true;});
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
      'Recommended Movies':function(root){catalogueRow(root,{name:'Recommended Movies',kind:'movie',path:'discover/movie?sort_by=popularity.desc',recommend:true});},
      'Recommended TV Shows':function(root){catalogueRow(root,{name:'Recommended TV Shows',kind:'tv',path:'discover/tv?sort_by=popularity.desc',recommend:true});},
      'Personalised Picks':function(root){
        if(!pixaSetting('homeCollections',true))return;
        var entry=piPersonalCollections().filter(function(item){return item.kind==='movie';})[0];
        catalogueRow(root,{name:'Personalised Picks',kind:'movie',path:entry?entry.path:'discover/movie?sort_by=vote_average.desc&vote_count.gte=500',recommend:true});
      },
      'Streaming Services':function(root){pixaProviders(function(rows){if(root.isConnected)providerTiles(root,rows,false);});}
    };
    tasks['Dynamic personalised collections']=function(root){
      if(!pixaSetting('homeCollections',true))return;
      var seen=Object.create(null);
      var seasonal=piSeasonalCollections(new Date()).slice(0,1);
      piPersonalCollections().slice(0,2).concat(seasonal).concat(rotatingCollections('movie',0,2),rotatingCollections('tv',0,2))
        .forEach(function(entry){
          if(seen[entry.name])return;seen[entry.name]=true;
          if(!entry.path)entry.path='discover/'+entry.kind+'?sort_by=popularity.desc'+entry.filter;
          catalogueRow(root,entry);
        });
    };
    tasks['Watched Movies']=function(root){watchedShelf(root,'Watched Movies','movie');};
    tasks['Watched TV Shows']=function(root){watchedShelf(root,'Watched TV Shows','series');};
    var defaults=Object.keys(tasks), alias={'Recommended for You Movies':'Recommended Movies','Recommended for You TV Shows':'Recommended TV Shows','Recently Watched Movies':'Watched Movies','Recently Watched TV Shows':'Watched TV Shows'};
    function names(key){return pixaSetting(key,[]).map(function(name){return alias[name]||name;});}
    var custom=names('homeOrder');
    if(custom.indexOf('Dynamic personalised collections')<0&&custom.indexOf('Streaming Services')>=0)
      custom.splice(custom.indexOf('Streaming Services')+1,0,'Dynamic personalised collections');
    var order=custom.concat(defaults).filter(function(name,index,all){return tasks[name]&&all.indexOf(name)===index;});
    var hidden=names('homeHidden');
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
  var oldInvalidate=pixaInvalidateDiscovery;
  pixaInvalidateDiscovery=function(){oldInvalidate();categoryKey='';if(!catalog.hidden&&!discover.hidden)categories();};
  window.pixaMacPresentation={open:open,expand:expand,putHeading:putHeading,lazy:lazy};
})();
