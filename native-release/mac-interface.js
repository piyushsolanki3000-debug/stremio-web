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
  var discover=el('discover'), highlights=el('discoverHighlights');
  var dashboardMode='all', route=null, origin=null;
  function kinds(){return dashboardMode==='all'?['movie','tv']:[dashboardMode];}
  function allows(kind){return dashboardMode==='all'||dashboardMode===kind;}
  var nav=el('discoverNav'), selector=node('div','',nav.parentNode), selectors={};
  nav.hidden=true;nav.style.setProperty('display','none','important');
  selector.className='pixaHomeModes';selector.hidden=el('homePanel').hidden;
  selector.setAttribute('role','group');
  selector.setAttribute('aria-label','Home content');
  [['all','All'],['movie','Movies'],['tv','TV Shows']].forEach(function(entry){
    var button=piButton(selector,entry[1],function(){setMode(entry[0]);});
    button.setAttribute('aria-pressed',String(entry[0]==='all'));
    selectors[entry[0]]=button;
  });
  var destination=node('section','',discover);destination.id='pixaMacDestination';
  discover.classList.add('pixaBrowsingDestination');
  el('discoverCatalog').hidden=true;
  var showPage=show;
  show=function(page){
    if(page==='discover'&&!route)page='homePanel';
    if(page!=='homeSearchPanel')piMacCancelSearch();
    var result=showPage(page);
    selector.hidden=(el('homePanel').hidden&&el('cwPanel').hidden&&(discover.hidden||!route))||page==='detail'||page==='player';
    if(!discover.hidden&&route)el('homeNav').setAttribute('aria-current','page');
    return result;
  };
  function setMode(next){
    if(next===dashboardMode)return;
    dashboardMode=next;
    Object.keys(selectors).forEach(function(kind){
      selectors[kind].setAttribute('aria-pressed',String(next===kind));
    });
    discoverFeedGeneration++;discoverFeedTime=0;
    ['discoverTrailers','discoverEpisodes','discoverMovies','discoverWeeklyPicks'].forEach(function(id){el(id).hidden=true;});
    renderContinue();
    if(!el('cwPanel').hidden)renderCwVertical();
    buildHome();
    if(!route||discover.hidden){window.scrollTo(0,0);return;}
    if(route.kind&&!allows(route.kind)){
      returnHome(0);
    }else if(route.reload){
      route.reload();
    }
  }
  function returnHome(scroll){
    route=null;origin=null;if(destination.pixaDispose){destination.pixaDispose();destination.pixaDispose=null;}destination.textContent='';
    show('homePanel');
    requestAnimationFrame(function(){window.scrollTo(0,scroll);});
  }
  var previousHomeClick=el('homeNav').onclick;
  el('homeNav').onclick=function(){
    if(route){route=null;origin=null;destination.textContent='';}
    previousHomeClick();
    buildHome();
  };
  function open(title,subtitle,render,kind,reload,replace){
    if(kind&&!allows(kind)){returnHome(0);return;}
    var nested=!replace&&route&&!discover.hidden, previous=null;
    if(!nested&&!replace)origin={page:lastBrowse,scroll:window.scrollY};
    if(nested){
      previous={content:document.createDocumentFragment(),scroll:window.scrollY,route:route,
        rails:Array.prototype.map.call(destination.querySelectorAll('.shelfRow'),function(rail){return [rail,rail.scrollLeft];})};
      while(destination.firstChild)previous.content.appendChild(destination.firstChild);
    }
    if(destination.pixaDispose){destination.pixaDispose();destination.pixaDispose=null;}
    destination.textContent='';
    route={kind:kind,reload:reload};
    show('discover');
    var back=piButton(destination,'‹ Back',function(){
      if(destination.pixaDispose){destination.pixaDispose();destination.pixaDispose=null;}
      if(previous&&(!previous.route.kind||allows(previous.route.kind))){
        destination.textContent='';destination.appendChild(previous.content);route=previous.route;
        if(route.reload&&route.mode!==dashboardMode){route.reload();return;}
        requestAnimationFrame(function(){
          previous.rails.forEach(function(entry){entry[0].scrollLeft=entry[1];if(entry[0].pixaResume)entry[0].pixaResume();});
          window.scrollTo(0,previous.scroll);
        });
        return;
      }
      var target=origin;
      if(target&&target.page!=='homePanel'&&target.page!=='discover'){
        route=null;origin=null;destination.textContent='';show(target.page);
        requestAnimationFrame(function(){window.scrollTo(0,target.scroll);});
      }else returnHome(target?target.scroll:0);
    });
    route.mode=dashboardMode;
    back.className='pixaBack';
    node('h1',title,destination).className='pixaDestinationTitle';
    if(subtitle)quiet(destination,subtitle);
    render(destination);
    window.scrollTo(0,0);
  }
  function primaryEntry(entry,network,kind,sort){
    return pixaDiscovery.query(kind,entry.region||pixaRegion(),entry.id,network,sort).replace(/&page=1$/,'');
  }
  function remoteList(rail,collection,options){
    var page=1,busy=false,done=false,seen=Object.create(null), policy=pixaPolicy();
    var buffer=[], target=30;
    var status=quiet(rail.parentNode,'Loading…');
    status.classList.add('pixaRailStatus');
    var retry=piButton(rail.parentNode,'Retry',load);retry.hidden=true;retry.className='pixaExplore';
    var sentinel=node('span','',rail);sentinel.className='pixaRailEnd';
    function stop(){if(observer)observer.disconnect();sentinel.remove();}
    function load(){
      if(busy||done||!rail.isConnected||!rail.getClientRects().length||liteNativeIsolating())return;
      busy=true;retry.hidden=true;
      var url=collection.path+(collection.path.indexOf('?')<0?'?':'&')+'page='+page;
      if(!options.vertical&&!collection.tag&&/^discover\//.test(url)&&policy.languages.length===1&&!policy.unknown)
        url+='&with_original_language='+policy.languages[0];
      piCollectionFetch(url,function(error,data){
        if(!rail.isConnected){busy=false;return;}
        if(error||!data||!Array.isArray(data.results)){
          busy=false;status.hidden=false;status.textContent='Could not load this collection.';
          retry.hidden=false;return;
        }
        var entries=data.results.filter(function(row){
          return row.id&&!row.adult&&!seen[row.id]&&(options.vertical||collection.tag||pixaDiscovery.eligible(row.original_language,policy.languages,policy.unknown))&&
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
            if(collection.watch==='library')return record&&!record.removed&&!record.temp;
            if(collection.watch==='liked')return record&&piPreference(record)==='liked';
            var state=record&&record.state;
            return !!(state&&state.timeOffset>0&&(!state.duration||state.timeOffset<state.duration)&&!watched);
          });
        }
        var query=new URLSearchParams(url.split('?')[1]);
        var providerID=query.get('with_watch_providers'), region=query.get('watch_region');
        if(providerID&&region){
          pixaIncludedTitles(entries,collection.kind,region,providerID,function(confirmed){verifyDetails(confirmed);},
            function(){return rail.isConnected;});
        }else verifyDetails(entries);
        function verifyDetails(entries){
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
        }
        function append(rows){
          if(!rail.isConnected){busy=false;return;}
          var genres=tmdbGenreLists[collection.kind==='tv'?'series':'movie']||[];
          var cards=rows.map(function(row){
            var item=piTitle(row,collection.kind);
            item.genres=genres.filter(function(genre){return (row.genre_ids||[]).indexOf(genre.id)>=0;})
              .map(function(genre){return genre.name;});return item;
          });
          if(collection.recommend)cards=pixaExperience.rank(cards.filter(function(item){
            return !libraryItems.some(function(record){
              return (record._id===item.id||String(record.piTMDB)===piTMDBID(item))&&
                (pixaHiddenWatched(record)||piPreference(record)==='disliked');
            });
          }));
          cards.forEach(function(title){
            if(seen[piTMDBID(title)]||collection.neighbor&&
              (collection.neighbor.pixaLeadingIds||[]).indexOf(title.id)>=0)return;
            seen[piTMDBID(title)]=true;
            if(!rail.pixaLeadingIds)rail.pixaLeadingIds=[];
            if(rail.pixaLeadingIds.length<4)rail.pixaLeadingIds.push(title.id);
            if(options.vertical)buffer.push(title);
            else insertTitle(title);
          });
          done=page>=Math.min(Number(data.total_pages)||1,500);page++;
          if(options.vertical){
            busy=false;
            if(buffer.length<target&&!done){setTimeout(load,0);return;}
            flush();
            return;
          }
          if(rail.pixaRestoreX){
            rail.scrollLeft=rail.pixaRestoreX;
            if(done||rail.scrollLeft>=rail.pixaRestoreX-1)rail.pixaRestoreX=0;
          }
          busy=false;status.hidden=Object.keys(seen).length>0;
          status.textContent=done?'No matching titles.':'Loading…';
          if(done){stop();if(options.complete)options.complete(Object.keys(seen).length);else if(!status.hidden&&!options.expanded)rail.parentNode.hidden=true;}
          else if(rail.scrollWidth-rail.scrollLeft-rail.clientWidth<150)
            setTimeout(load,0);
        }
      });
    }
    function insertTitle(title){
      var card=piCard(rail,title);
      if(options.insert)options.insert(card,collection.kind);
      else rail.insertBefore(card,sentinel);
    }
    function flush(){
      buffer.splice(0,target).forEach(insertTitle);
      status.hidden=rail.children.length>1;
      if(done&&!buffer.length){
        status.textContent='No matching titles.';
        stop();
      }
    }
    var baselineScroll=null;
    function nextGrid(event){
      if(!options.vertical||!rail.isConnected||retrying()||busy)return;
      if(baselineScroll===null){baselineScroll=window.scrollY;return;}
      if(window.scrollY<=baselineScroll||sentinel.getBoundingClientRect().top>innerHeight+160)return;
      baselineScroll=window.scrollY;
      if(buffer.length>=target||done)flush();else load();
    }
    function retrying(){return !retry.hidden;}
    if(options.vertical){
      addEventListener('scroll',nextGrid,{passive:true,signal:options.signal});
      lazy(rail,function(){baselineScroll=window.scrollY;load();});
      return;
    }
    var observer=window.IntersectionObserver&&new IntersectionObserver(function(entries){
      if(entries[0].isIntersecting)load();
    },{root:rail,rootMargin:'0px 160px'});
    if(observer)observer.observe(sentinel);
    rail.pixaResume=function(){
      if(!done&&observer){observer.unobserve(sentinel);observer.observe(sentinel);}
    };
    rail.addEventListener('scroll',function(){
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
  function contextualShelf(collection,suffix,patch){
    var base=collection.path.split('?'), params=new URLSearchParams(base[1]||'');
    Object.keys(patch||{}).forEach(function(key){
      var previous=params.get(key), value=String(patch[key]);
      if(key==='with_genres'&&previous)value=previous+','+value;
      if(previous&&key.endsWith('.gte')&&previous>value)value=previous;
      if(previous&&key.endsWith('.lte')&&previous<value)value=previous;
      params.set(key,value);
    });
    return Object.assign({},collection,{name:suffix,path:base[0]+'?'+params.toString()});
  }
  function filterDecade(collection,genre,year){
    var patch={};
    if(genre)patch.with_genres=genre;
    if(year){
      var field=collection.kind==='movie'?'primary_release_date':'first_air_date';
      patch[field+'.gte']=year+'-01-01';
      patch[field+'.lte']=year+'-12-31';
    }
    return contextualShelf(collection,collection.name,patch);
  }
  function decadeControls(parent,collection,host,render){
    var heading=parent.querySelector('.pixaDestinationTitle');
    var header=node('div','',parent);
    header.className='pixaDecadeHeader';
    parent.insertBefore(header,heading);
    header.appendChild(heading);
    var filters=node('div','',header);filters.className='pixaDecadeFilters';
    var genre=node('select','',filters), year=node('select','',filters);
    genre.setAttribute('aria-label','Genre');year.setAttribute('aria-label','Year');
    node('option','All genres',genre).value='';
    node('option','All years',year).value='';
    var start=collection.decade===1970?1874:collection.decade;
    for(var value=collection.decade+9;value>=start;value--)node('option',String(value),year).value=value;
    var type=collection.kind==='tv'?'series':'movie';
    function choices(list){
      list.forEach(function(entry){node('option',entry.name,genre).value=entry.id;});
    }
    if(tmdbGenreLists[type])choices(tmdbGenreLists[type]);
    else tmdb('genre/'+collection.kind+'/list',function(error,data){
      if(!error&&filters.isConnected&&data&&Array.isArray(data.genres))choices(data.genres);
    });
    function apply(){
      host.textContent='';
      render(host,filterDecade(collection,genre.value,year.value),genre.value,year.value);
    }
    genre.onchange=year.onchange=apply;
    apply();
  }
  function expand(collection){
    if(collection.smart){smartFilters(collection);return;}
    open(collection.name,collection.subtitle||'',function(parent){
      if(collection.decade)decadeControls(parent,collection,node('div','',parent),render);
      else render(parent,collection);
    },collection.kind);
    function render(parent,collection){
      var split=collection.path.split('?'), params=new URLSearchParams(split[1]||'');
      catalogueRow(parent,contextualShelf(collection,'Popular',{sort_by:'popularity.desc'}));
      catalogueRow(parent,Object.assign(contextualShelf(collection,'Recommended for You',{sort_by:'popularity.desc'}),{recommend:true}));
      catalogueRow(parent,contextualShelf(collection,'Top Rated',{sort_by:'vote_average.desc','vote_count.gte':100}));
      catalogueRow(parent,contextualShelf(collection,'Hidden Gems',{sort_by:'vote_average.desc','vote_count.gte':80,'vote_count.lte':2500}));
      if(/^discover\//.test(split[0])){
        var genreList=tmdbGenreLists[collection.kind==='tv'?'series':'movie']||[];
        var day=Math.floor(Date.now()/86400000), context=params.get('with_genres')||'';
        var rotating=genreList.filter(function(genre){return context.split(',').indexOf(String(genre.id))<0;});
        rotating.slice(day%Math.max(rotating.length,1)).concat(rotating.slice(0,day%Math.max(rotating.length,1)))
          .slice(0,3).forEach(function(genre){catalogueRow(parent,contextualShelf(collection,genre.name,{with_genres:genre.id}));});
      }
    }
  }
  function smartFilters(collection){
    open(collection.name,collection.subtitle||'Catalogue from TMDB',function(parent){
      var gridHost=node('div','',parent), controller=null;
      destination.pixaDispose=function(){if(controller)controller.abort();};
      function render(filters){
        if(controller)controller.abort();
        controller=new AbortController();
        gridHost.textContent='';
        var grid=node('div','',gridHost);grid.className='pixaSmartGrid';
        remoteList(grid,Object.assign({},collection,filters),{expanded:true,vertical:true,signal:controller.signal});
      }
      if(/^discover\//.test(collection.path)){
        var form=node('form','',parent);parent.insertBefore(form,gridHost);
        form.className='pixaSmartFilters';
        function select(label,values){
          var holder=node('label',label,form), input=node('select','',holder);
          input.setAttribute('aria-label',label);
          values.forEach(function(value){node('option',value[1],input).value=value[0];});
          return input;
        }
        function input(label,min,max){
          var holder=node('label',label,form), field=node('input','',holder);
          field.setAttribute('aria-label',label);field.type='number';field.min=min;field.max=max;return field;
        }
        var movie=collection.kind==='movie', date=movie?'primary_release_date':'first_air_date';
        var genres=tmdbGenreLists[movie?'movie':'series']||[];
        var genre=select('Genre',[['','Any']].concat(genres.map(function(item){return [item.id,item.name];})));
        var sort=select('Sort by',[['','Default'],['popularity.desc','Popularity'],['vote_average.desc','Rating'],
          [date+'.desc','Release date'],[(movie?'original_title':'name')+'.asc','Title']]);
        var watch=select('Watch status',[['','Any'],['watched','Watched'],['unwatched','Unwatched'],['progress','In progress'],['library','In Library'],['liked','Liked']]);
        var start=input('From year',1870,2100), end=input('To year',1870,2100), rating=input('Minimum rating',0,10);
        rating.step='.5';
        var minRuntime=movie?input('Minimum runtime',1,1000):null;
        var maxRuntime=movie?input('Maximum runtime',1,1000):null;
        var maxRating=input('Maximum rating',0,10);maxRating.step='.5';
        var locale=select('Original language',[['','Any'],['en','English'],['hi','Hindi'],['fr','French'],['ja','Japanese'],['ko','Korean'],['es','Spanish']]);
        var decade=select('Decade',[['','Any']].concat(Array.from({length:12},function(_,index){var year=2020-index*10;return [year,year+'s'];})));
        var country=node('input','',node('label','Country code',form));
        country.pattern='[A-Za-z]{2}';country.placeholder='US';
        var direction=select('Direction',[['desc','Descending'],['asc','Ascending']]);
        var providerField=select('Streaming provider',[['','Any']]);
        pixaProviders(function(providers){
          if(!providerField.isConnected)return;
          providers.forEach(function(entry){node('option',entry.name,providerField).value=entry.id;});
        });
        var networkField=movie?null:input('TMDB network ID',1,100000);
        var companyField=input('TMDB company ID',1,10000000);
        var keywordField=input('TMDB keyword ID',1,10000000);
        var castField=movie?input('TMDB actor ID',1,10000000):null;
        var crewField=movie?input('TMDB director / crew ID',1,10000000):null;
        var release=select('Release status',[['','Any'],['released','Released'],['upcoming','Upcoming']]);
        var certification=movie?node('input','',node('label','Certification',form)):null;
        if(certification){certification.maxLength=8;certification.placeholder='PG-13';}
        var tvStatus=movie?null:select('Series status',[['','Any'],['0','Returning'],['1','Planned'],['2','In production'],['3','Ended'],['4','Cancelled'],['5','Pilot']]);
        var apply=node('button','Apply filters',form);apply.type='submit';
        var reset=node('button','Reset',form);reset.type='reset';
        var summary=node('p','',form);summary.className='pixaFilterSummary';summary.setAttribute('role','status');
        form.onreset=function(){summary.textContent='';render({});};
        form.onsubmit=function(event){
          event.preventDefault();
          var base=collection.path.split('?'), params=new URLSearchParams(base[1]||'');
          if(genre.value){
            var current=params.get('with_genres');
            params.set('with_genres',current?current+','+genre.value:genre.value);
          }
          if(sort.value)params.set('sort_by',sort.value.split('.')[0]+'.'+direction.value);
          if(locale.value)params.set('with_original_language',locale.value);
          if(country.value)params.set('with_origin_country',country.value.toUpperCase());
          if(decade.value){
            params.set(date+'.gte',decade.value+'-01-01');
            params.set(date+'.lte',(Number(decade.value)+9)+'-12-31');
          }
          if(maxRating.value)params.set('vote_average.lte',maxRating.value);
          if(minRuntime&&minRuntime.value)params.set('with_runtime.gte',minRuntime.value);
          var dateToday=new Date().toISOString().slice(0,10);
          function bound(field,value,compare){
            var current=params.get(field);
            if(!current||compare(value,current))params.set(field,value);
          }
          if(release.value==='released')bound(date+'.lte',dateToday,function(a,b){return a<b;});
          if(release.value==='upcoming'){
            var tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
            bound(date+'.gte',tomorrow,function(a,b){return a>b;});
          }
          if(certification&&certification.value.trim()){
            params.set('certification_country',pixaRegion());params.set('certification',certification.value.trim().toUpperCase());
          }
          if(providerField.value){
            params.set('watch_region',pixaRegion());params.set('with_watch_providers',providerField.value);
          }
          [[networkField,'with_networks'],[companyField,'with_companies'],[keywordField,'with_keywords'],
            [castField,'with_cast'],[crewField,'with_crew'],[tvStatus,'with_status']].forEach(function(entry){
            if(entry[0]&&entry[0].value)params.set(entry[1],entry[0].value);
          });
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
          var minYear=params.get(date+'.gte'), maxYear=params.get(date+'.lte');
          if((minYear&&maxYear&&minYear>maxYear)||(rating.value&&maxRating.value&&Number(rating.value)>Number(maxRating.value))||
              (minRuntime&&maxRuntime&&minRuntime.value&&maxRuntime.value&&Number(minRuntime.value)>Number(maxRuntime.value))){
            summary.textContent='These ranges do not overlap. Adjust the filters and try again.';return;
          }
          var active=[];
          Array.prototype.forEach.call(form.querySelectorAll('select,input'),function(control){
            if(!control.value||control===direction&&!sort.value)return;
            var label=control.getAttribute('aria-label')||control.closest('label').firstChild.textContent;
            var option=control.selectedOptions&&control.selectedOptions[0];
            active.push(label+' '+(option?option.textContent:control.value));
          });
          summary.textContent=active.join(' · ');
          render({path:base[0]+'?'+params.toString(),watch:watch.value});
        };
      }
      render({});
    },collection.kind);
  }
  function catalogueRow(root,collection,action){
    if(!allows(collection.kind))return;
    if(root.pixaShelfKeys){
      var definition=collection.path.split('?'), params=new URLSearchParams(definition[1]||'');
      if(params.get('sort_by')==='popularity.desc')params.delete('sort_by');
      if(params.has('with_genres'))params.set('with_genres',params.get('with_genres').split(',').sort().join(','));
      if((collection.runtime||params.has('with_genres'))&&!params.has('vote_average.gte'))params.delete('vote_count.gte');
      params.sort();
      var ranked=params.toString()===''&&!!collection.recommend;
      var key=collection.kind+'|'+definition[0]+'|'+params.toString()+'|'+
        [ranked,collection.genre||'',!!collection.recent,!!collection.runtime].join('|');
      if(root.pixaShelfKeys[key])return;
      root.pixaShelfKeys[key]=true;
    }
    var rail=piRail(root,collection.name);
    if(action){
      var heading=rail.parentNode.querySelector('h2');
      piButton(heading,'See All',action||function(){expand(collection);});
    }
    if(collection.recommend)collection.neighbor=root.pixaLastRail;
    root.pixaLastRail=rail;
    remoteList(rail,collection,{expanded:false});
  }
  function tagShelves(parent,tag,entry){
    kinds().forEach(function(kind){
      var path=entry?primaryEntry(entry,false,kind,'popularity.desc'):'discover/'+kind+'?sort_by=popularity.desc&include_adult=false';
      catalogueRow(parent,{name:kind==='movie'?'Movies':'TV Shows',kind:kind,
        path:path+'&with_keywords='+encodeURIComponent(tag.id),tag:true});
    });
  }
  window.pixaOpenTag=function(tag,replace){
    open(tag.name,'',function(parent){tagShelves(parent,tag);},null,function(){pixaOpenTag(tag,true);},replace);
  };
  function providerTags(parent,entry,original){
    var section=node('section','',parent);section.className='pixaProviderTags';section.hidden=true;
    node('h2','Trending Tags',section);
    var rail=pixaTags.rail(section,'Trending Tags for '+entry.name);
    var filtered=node('div','',parent), selected=null;
    filtered.hidden=true;
    pixaTags.trending(kinds().map(function(kind){
      return {kind:kind,path:primaryEntry(entry,false,kind,'popularity.desc')+'&page=1',
        region:entry.region||pixaRegion(),provider:entry.id};
    }),function(rows){
      if(!section.isConnected||!rows.length)return;
      section.hidden=false;
      pixaTags.chips(rail,rows,function(tag,button){
        var clear=selected===tag.id;selected=clear?null:tag.id;
        Array.prototype.forEach.call(rail.children,function(chip){
          chip.setAttribute('aria-pressed',String(chip===button&&!clear));
        });
        original.hidden=!clear;
        filtered.textContent='';filtered.hidden=clear;
        if(!clear)tagShelves(filtered,tag,entry);
      });
      Array.prototype.forEach.call(rail.children,function(chip){chip.setAttribute('aria-pressed','false');});
    });
  }
  function provider(entry,network,replace){
    var subtitle=network?'Original television network · TMDB':'';
    open(entry.name,subtitle,function(parent){
      if(!network)quiet(parent,'Catalogue data: TMDB and JustWatch').classList.add('pixaProviderAttribution');
      var original=node('div','',parent);
      if(!network){
        providerTags(parent,entry,original);
        parent.appendChild(original);
        kinds().forEach(function(kind){browseCards(original,kind,false,entry);});
      }
      (network?['tv']:kinds()).forEach(function(kind){
        var group=node('div','',original);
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
    },network?'tv':null,function(){provider(entry,network,true);},replace);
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
      tile.className='pixaProviderTile pixaProviderBrand';
      var brands={8:'#070707',9:'#fff',337:'#071d47',350:'#080808',15:'#101d19',386:'#070707',526:'#160f29'};
      tile.style.setProperty('--pixa-provider-color',brands[entry.id]||'#101017');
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
  piDiscoverRecommendations=pixaRecoverSeedLanguages;
  ['discoverRecommendedMovies','discoverRecommendedTV'].forEach(function(id){el(id).classList.add('pixaDiscard');});
  function combinedShelf(root,name,definitions){
    var sources=definitions.filter(function(definition){return allows(definition.kind);});
    if(!sources.length)return;
    var rail=piRail(root,name), remaining=sources.length, total=0;
    var counts={movie:0,tv:0}, items={movie:[],tv:[]};
    sources.forEach(function(definition){
      remoteList(rail,definition,{expanded:false,insert:function(card,kind){
        var other=kind==='movie'?'tv':'movie', index=counts[kind]++;
        var anchor=items[other][kind==='movie'?index:index+1];
        items[kind].push(card);
        if(anchor)rail.insertBefore(card,anchor);
        else rail.insertBefore(card,rail.querySelector('.pixaRailEnd'));
      },complete:function(count){
        total+=count;if(!--remaining&&!total)rail.parentNode.hidden=true;
      }});
    });
  }
  function homeHighlights(root){
    [['Recently Released',[4,5]],['Popular',[0,2]],['Top Rated',[1,3]]].forEach(function(group){
      combinedShelf(root,group[0],group[1].map(function(index){
        var config=general[index], recent=index>=4;
        return {kind:config[1],recent:recent,path:recent?piRecently(config[1]):config[2]};
      }));
    });
    combinedShelf(root,'Trending',['movie','tv'].map(function(kind){return {kind:kind,path:'trending/'+kind+'/week'};}));
    var feeds=node('div','',root);
    feeds.className='pixaHomeFeeds';feeds.appendChild(highlights);highlights.hidden=false;
    lazy(feeds,function(){loadDiscoverHighlights();pixaTags.home(kinds(),pixaOpenTag);});
  }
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
    return pixaExperience.rank(rows.map(function(row){
      var title=piTitle(row,kind);
      title.genres=genres.filter(function(genre){return (row.genre_ids||[]).indexOf(genre.id)>=0;})
        .map(function(genre){return genre.name;});
      return title;
    }));
  }
  function picks(root){
    if(!tmdbKey())return;
    var rail=piRail(root,'Picks of the Day'), status=quiet(rail.parentNode,'Loading picks…');
    var policy=pixaPolicy();
    function load(){
      var types=kinds(), rows={movie:[],tv:[]}, remaining=types.length, failed=false;
      status.textContent='Loading picks…';
      types.forEach(function(kind){
        var path='discover/'+kind+'?sort_by=vote_average.desc&vote_count.gte=200&include_adult=false';
        if(policy.languages.length===1&&!policy.unknown)path+='&with_original_language='+policy.languages[0];
        var candidates=[], seen=Object.create(null);
        function fetchPage(page){
          piCollectionFetch(path+'&page='+page,function(error,data){
            if(!rail.isConnected)return;
            failed=failed||!!error;
            (data&&data.results||[]).forEach(function(row){
              if(!seen[row.id]&&recommended(row,kind,policy)){seen[row.id]=true;candidates.push(row);}
            });
            if(!error&&candidates.length<10&&page<Math.min(data&&Number(data.total_pages)||1,500)){fetchPage(page+1);return;}
            rows[kind]=rankRows(candidates,kind);
            if(--remaining)return;
            var selection=pixaIntelligent.picks(rows.movie,rows.tv,Date.now());
            selection.forEach(function(title){piCard(rail,title);});
            status.hidden=selection.length>0;
            if(!selection.length){
              status.textContent=failed?'Could not load picks.':'No eligible picks today.';
              if(!failed)rail.parentNode.hidden=true;
              else piButton(status,'Retry',function(){load();});
            }
          });
        }
        fetchPage(1);
      });

    }
    lazy(rail,load);
  }
  function activityRows(root){
    var labels={liked:'Because You Liked ',watched:'Because You Watched ',saved:'Because You Added '};
    var taste=pixaExperience.profile();
    var preferred=Array.from(taste.features.entries()).filter(function(entry){
      return /^decade:\d+$/.test(entry[0])&&entry[1]>0;
    }).sort(function(a,b){return b[1]-a[1];})[0];
    var seeds=pixaMacTaste.seeds(pixaExperience.profile(),kinds(),Date.now(),8), titles=new Set();
    seeds.forEach(function(seed){
      var title=labels[seed.signal]+seed.row.name+(seed.signal==='saved'?' to Your List':'');
      if(titles.has(title))return;
      titles.add(title);
      var rail=piRail(root,title);
      lazy(rail,function(){
        function render(error,record){
          if(!rail.isConnected)return;
          if(error||!record||!record.id){rail.parentNode.hidden=true;return;}
          remoteList(rail,{name:title,kind:seed.kind,path:seed.kind+'/'+record.id+'/recommendations',recommend:true},{expanded:false});
        }
        var known=seed.metadata.id||seed.row.piTMDB;
        if(known)render(null,{id:known});else tmdbFind({id:seed.row._id,type:seed.row.type},render);
      });
    });
    if(allows('movie')){
      var people=Array.from(taste.features.entries()).filter(function(entry){
        return /^(actor|director):\d+$/.test(entry[0])&&entry[1]>0;
      }).sort(function(a,b){return b[1]-a[1];}).slice(0,6);
      if(people.length){
        var person=people[Math.floor(Date.now()/86400000)%people.length][0];
        var credit=taste.records.find(function(entry){return entry.metadata.names&&entry.metadata.names[person];});
        if(credit){
          var parts=person.split(':'), actor=parts[0]==='actor', name=credit.metadata.names[person];
          catalogueRow(root,{kind:'movie',name:actor?'Films Featuring '+name:'Films with '+name+' in the Crew',
            recommend:true,path:'discover/movie?sort_by=popularity.desc&'+(actor?'with_cast':'with_crew')+'='+parts[1]});
        }
      }
    }
    if(preferred){
      var year=Number(preferred[0].split(':')[1]);
      combinedShelf(root,'From Your Favourite Decade · '+year+'s',kinds().map(function(media){
        var field=media==='movie'?'primary_release_date':'first_air_date';
        return {kind:media,recommend:true,path:'discover/'+media+'?sort_by=popularity.desc&'+field+'.gte='+year+'-01-01&'+field+'.lte='+(year+9)+'-12-31'};
      }));
    }
  }
  function styleCategory(button,key){
    var palette=['#703441','#6a3e23','#705520','#36583d','#235a59','#36517c','#593d72','#69385f'];
    var index=0;
    for(var i=0;i<key.length;i++)index=(index*31+key.charCodeAt(i))>>>0;
    button.className='pixaCategoryCard';
    button.style.setProperty('--pixa-category-color',palette[index%palette.length]);
  }
  function variedThemes(kind,surface){
    var rotated=rotatingCollections(kind,surface,4);
    var daily=rotated.pop();
    var genre=function(rule){return ((rule.filter.match(/with_genres=([\d,]+)/)||[])[1]||'').split(',');};
    var similar=genre(daily).filter(Boolean);
    var alternate=rotated.find(function(rule){return !genre(rule).some(function(id){return similar.indexOf(id)>=0;});});
    return alternate?[alternate,daily]:[daily];
  }
  function browseCards(root,kind,decades,service){
    var type=kind==='movie'?'movie':'series', genreList=tmdbGenreLists[type];
    if(!decades&&!genreList){
      var slot=node('div','',root), key=tmdbKey();
      tmdb('genre/'+kind+'/list',function(error,data){
        if(!slot.isConnected||tmdbKey()!==key)return;
        if(error||!data||!Array.isArray(data.genres)){slot.remove();return;}
        tmdbGenreLists[type]=data.genres;
        browseCards(slot,kind,false,service);
      });
      return;
    }
    var field=kind==='movie'?'primary_release_date':'first_air_date';
    var specs=decades?[1970,1980,1990,2000,2010,2020].map(function(year){
      return [year===1970?'Classics before 1980':year+'–'+(year+9),
        (year===1970?'':field+'.gte='+year+'-01-01&')+field+'.lte='+(year+9)+'-12-31'];
    }):genreList.map(function(genre){return [genre.name,'with_genres='+genre.id];});
    if(!specs.length)return;
    var rail=piRail(root,decades?(kind==='tv'?'Browse TV Shows by Decade':'Browse Movies by Decade'):kind==='movie'?'Browse Movie Genres':'Browse TV Show Genres');
    var used=Object.create(null),policy=pixaPolicy();
    specs.forEach(function(spec,index){
      var base=service?primaryEntry(service,false,kind,'popularity.desc'):'discover/'+kind+'?sort_by=popularity.desc';
      var collection={name:spec[0],kind:kind,path:base+'&'+spec[1],decade:decades?[1970,1980,1990,2000,2010,2020][index]:null};
      var button=piButton(rail,spec[0],function(){expand(collection);});
      styleCategory(button,kind+spec[0]);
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
    var rail=piRail(parent,'Collections');
    var groups=[
      ['Seasonal',function(){return piSeasonalCollections(new Date());}],
      ['Trending',function(){return piTrendingDefinitions.concat([
        {kind:'movie',name:'Trending Movies',path:'trending/movie/week'},
        {kind:'tv',name:'Trending TV Shows',path:'trending/tv/week'}]);}],
      ['For You',function(){return piPersonalCollections().concat(kinds().reduce(function(rows,kind){
        return rows.concat(variedThemes(kind,'for-you').map(function(rule){
          rule.path='discover/'+kind+'?sort_by=popularity.desc'+rule.filter;return rule;
        }));
      },[]));}],
      ['Always Available',function(){return piCollectionActions;}]
    ];
    groups.forEach(function(group){
      styleCategory(piButton(rail,group[0],function showGroup(replace){
        open(group[0],'',function(page){
          page.pixaShelfKeys=Object.create(null);
          var rows=group[1]().filter(function(entry){return allows(entry.kind);});
          if(!rows.length)quiet(page,'No matching collections are available right now.');
          rows.forEach(function(entry){catalogueRow(page,entry);});
        },null,function(){showGroup(true);},replace===true);
      }),group[0]);
    });
    if(!allows('movie'))return;
    var discovered=Object.create(null);
    pixaExperience.profile().records.forEach(function(entry){
      var collection=entry.metadata.collection;
      if(collection&&collection.id&&collection.name)discovered[collection.id]=[collection.id,collection.name];
    });
    var official=new Set(entries.map(function(entry){return entry[0];}));
    entries=entries.concat(Object.values(discovered).filter(function(entry){return !official.has(entry[0]);}));
    var day=Math.floor(Date.now()/86400000);
    entries.sort(function(a,b){return pixaMacTaste.hash(day+':'+a[0])-pixaMacTaste.hash(day+':'+b[0]);});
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
            var films=piRail(destination,'Main Franchise Movies');
            parts.forEach(function(part){
              var title=piTitle(part,'movie'), poster=piCard(films,title);
              if(watched(part)){
                node('span','Watched',poster).className='pixaWatchedBadge';
                poster.setAttribute('aria-label',title.name+', watched');
              }
            });
            if(parts[0]&&parts[0].id){
              catalogueRow(destination,{name:'Similar Movies',kind:'movie',path:'movie/'+parts[0].id+'/similar'});
              catalogueRow(destination,{name:'Recommended for Franchise Fans',kind:'movie',path:'movie/'+parts[0].id+'/recommendations',recommend:true});
            }
          });
        },'movie');
      });
      styleCategory(card,entry[1]);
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
      if(kind&&record.type!==kind)return;
      var at=historyDate(record), key=pixaMacTaste.identity(record,pixaExperience.metadata(record));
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
    pixaExperience.enrich();
    ['featuredHome','homeWatchHistory','watchlistHome'].forEach(function(id){el(id).hidden=true;});
    var content=el('homeCatalogs');
    var policy=pixaPolicy(), known=pixaLanguageCache();
    var equivalent=JSON.stringify([dashboardMode,pixaExperience.revision(),tmdbKey(),pixaSettings(),policy.languages,policy.unknown,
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
    highlights.hidden=true;discover.insertBefore(highlights,destination);
    content.textContent='';
    var fragment=node('div','',content);fragment.pixaShelfKeys=Object.create(null);
    var tasks={
      'Picks of the Day':picks,
      'Your Next Watch':function(root){
        if(!tmdbKey())return;
        combinedShelf(root,'Your Next Watch',['movie','tv'].map(function(kind){
          return {kind:kind,path:'discover/'+kind+'?sort_by=popularity.desc',recommend:true};
        }));
      },
      'Personalised Collections':function(root){if(tmdbKey())activityRows(root,dashboardMode==='all'?null:dashboardMode);},
      'Streaming Services':function(root){var slot=node('div','',root);pixaProviders(function(rows){if(slot.isConnected)providerTiles(slot,rows,false);});},
      'Browse Genres':function(root){if(tmdbKey()){kinds().forEach(function(kind){browseCards(root,kind,false);});}},
      'Browse by Decade':function(root){if(tmdbKey())kinds().forEach(function(kind){browseCards(root,kind,true);});},
      'Collections':function(root){if(tmdbKey())shortcuts(root);},
      'Highlights':function(root){if(tmdbKey())homeHighlights(root);},
      'Dynamic personalised collections':function(root){
        if(!tmdbKey()||!pixaSetting('homeCollections',true))return;
        var seasonal=pixaSetting('seasonalSpotlights',true)?piSeasonalCollections(new Date()):[];
        kinds().forEach(function(kind){
          var themes=variedThemes(kind,'home');
          if(kind==='movie'&&seasonal.length)themes[themes.length-1]=seasonal[Math.floor(Date.now()/86400000)%seasonal.length];
          themes.forEach(function(entry){
            if(!entry.path)entry.path='discover/'+entry.kind+'?sort_by=popularity.desc'+entry.filter;
            catalogueRow(root,entry);
          });
        });
        curatedShelves(root);
      },
      'Watch History':function(root){watchedShelf(root,'Watch History',dashboardMode==='all'?null:dashboardMode==='movie'?'movie':'series');}
    };
    var defaults=Object.keys(tasks);
    var custom=pixaSetting('macIntelligentHomeOrder',[]);
    var order=['Picks of the Day','Your Next Watch'].concat(custom,defaults).filter(function(name,index,all){
      return tasks[name]&&name!=='Watch History'&&all.indexOf(name)===index;
    }).concat('Watch History');
    var hidden=pixaSetting('homeHidden',[]);
    order.forEach(function(name){
      if(['Picks of the Day','Your Next Watch','Watch History'].indexOf(name)>=0||hidden.indexOf(name)<0)tasks[name](fragment);
    });
  };
  function shortcuts(root){
    franchiseCards(root);
    var filters=piRail(root,'Smart Filters');
    kinds().forEach(function(kind){
      var label=kind==='movie'?'Filter Movies':'Filter TV Shows';
      var card=piButton(filters,label,function(){expand({name:label,kind:kind,smart:true,path:'discover/'+kind+'?sort_by=popularity.desc'});});
      styleCategory(card,label);
    });
  }
  function curatedShelves(root){
    var week=Math.floor(Date.now()/604800000);
    var rules=[
      ['Critically Acclaimed Thrillers','movie','with_genres=53&vote_average.gte=7&vote_count.gte=250'],
      ['Science Fiction Essentials','movie','with_genres=878&vote_count.gte=300'],
      ['British Crime and Mystery','tv','with_origin_country=GB&with_genres=80,9648'],
      ['Movies Under 90 Minutes','movie','with_runtime.lte=89&vote_count.gte=100'],
      ['Documentaries','tv','with_genres=99&vote_count.gte=50'],
      ['Hollywood Classics','movie','with_origin_country=US&primary_release_date.lte=1979-12-31']
    ];
    var offset=week%rules.length;
    var curated=piPersonalCollections().concat(pixaSetting('seasonalSpotlights',true)?piSeasonalCollections(new Date()):[],rules.slice(offset).concat(rules.slice(0,offset)).map(function(rule){
      return {name:rule[0],kind:rule[1],path:'discover/'+rule[1]+'?sort_by=popularity.desc&'+rule[2],runtime:rule[0]==='Movies Under 90 Minutes'};
    }),piTrendingDefinitions);
    curated.concat(kinds().reduce(function(rows,kind){
      return rows.concat(rotatingCollections(kind,'categories',8));
    },[])).forEach(function(collection){
      if(!collection.path)collection.path='discover/'+collection.kind+'?sort_by=popularity.desc'+collection.filter;
      catalogueRow(root,collection);
    });
    if(allows('tv'))pixaNetworks.filter(function(entry){return pixaSetting('networks',[]).indexOf(entry.id)>=0;}).forEach(function(entry){
      var rail=piRail(root,entry.name);styleCategory(piButton(rail,entry.name,function(){provider(entry,true);}),entry.name);
    });
  }
  var decorate=piDecorateDetail;
  piDecorateDetail=function(media,meta,preview){
    decorate(media,meta,preview);
    var panel=preview.querySelector('.pixaRecommendationControls');
    if(panel)panel.remove();
  };
  var homeSections=['Picks of the Day','Your Next Watch','Streaming Services','Personalised Collections',
    'Browse Genres','Browse by Decade','Collections','Highlights','Dynamic personalised collections'];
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
  pixaInvalidateDiscovery=function(){oldInvalidate();discoverFeedGeneration++;};
  window.pixaHomeMode=function(){return dashboardMode;};
  window.pixaMacPresentation={open:open,expand:expand,putHeading:putHeading,lazy:lazy};
})();
