const assert=require('node:assert/strict');
const fs=require('node:fs');
const {webkit, chromium}=require('playwright-core');
(async()=>{
  const browser=process.env.PW_ENGINE==='webkit'?await webkit.launch():
    await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  try {
    const [width,height]=[768,1024];
    const page=await browser.newPage({viewport:{width,height},hasTouch:true});
    const errors=[],urls=[],legacyRequests=[];
    let offline=false;
    page.on('pageerror',error=>errors.push(error.message));
    const document=fs.readFileSync(process.argv[2],'utf8').replace('var saved=piProfile;',
      'var originalFixtureCard=piCard;piCard=function(rail,title,mode){var card=originalFixtureCard(rail,title,mode);card.dataset.fixtureKind=piKind(title);return card;};window.pixaFixture={warm:function(){var path="discover/movie?fixture_cache=1";piCollectionCache[path]={at:1,value:{results:[{id:777}]}};return new Promise(function(resolve){piCollectionFetch(path,function(error,data){resolve(error?null:data.results[0].id);});});},show:show,renderResume:function(button){liteHeroIcon(button);},completeFixture:function(record,next){nextVideos[record.video]={id:record.item,resumeVideo:next};finishCloud(record);},journal:function(target){if(typeof pixaJournal==="undefined")return false;pixaJournal.show(target);return true;},mark:function(media,ids,targets,watched){return new Promise(function(resolve){cloudWatch(media,ids,targets,watched,resolve);});},record:function(record,pos,dur,done){pixaJournal.checkpoint(record,pos,dur,done);},endJournal:function(){pixaJournal.end();},cast:function(name,id){actorProfile({name:name,tmdbId:id},el("homePanel"));},presentation:function(){return typeof pixaHomePresentation==="undefined"?null:pixaHomePresentation.stats();},content:function(){settingsPage(settingsCards.indexOf(pixaContent));},learn:function(){libraryItems=libraryItems.map(function(row){return Object.assign({},row,{_mtime:new Date().toISOString()});});buildHome();}};var saved=piProfile;');
    const future=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
    const recent=new Date(Date.now()-4*86400000).toISOString().slice(0,10);
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(/(^|\.)(strem\.io|stremio\.com|trakt\.tv|trakt\.com)$/.test(url.hostname)){
        legacyRequests.push(url.hostname);return route.abort();
      }
      if(url.hostname==='fixture.test'){
        if(url.pathname.endsWith('/PixaMacIcon.png'))return route.fulfill({contentType:'image/png',
          path:require('node:path').join(require('node:path').dirname(process.argv[2]), 'PixaMacIcon.png')});
        return route.fulfill({contentType:'text/html',body:document});
      }
      if(offline)return route.abort('internetdisconnected');
      if(url.hostname==='image.tmdb.org')return route.fulfill({contentType:'image/svg+xml',
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="hsl('+
          ((Number((url.pathname.match(/(\d+)\.svg$/)||[])[1])||0)*49+160)%360+',25%,26%)"/><circle cx="100" cy="120" r="65" fill="#879392"/></svg>'});
      if(url.hostname!=='api.themoviedb.org')return route.abort();
      urls.push(url);
      if(/\/(movie|tv)\/\d+\/(?:aggregate_)?credits$/.test(url.pathname))
        return route.fulfill({json:{cast:[{id:1,name:'Jim Parsons',profile_path:'/9.svg'}],crew:[]}});
      if(/\/person\/\d+\/combined_credits$/.test(url.pathname)){
        const actor=Number(url.pathname.split('/').at(-2));
        return route.fulfill({json:{cast:['movie','tv'].flatMap((kind,series)=>
          Array.from({length:53},(_,index)=>({
            id:100000+actor*200+series*60+index,media_type:kind,
            title:kind==='movie'?'Movie credit '+index:undefined,name:kind==='tv'?'TV credit '+index:undefined,
            poster_path:'/'+(index+1)+'.svg',release_date:'2020-05-11',first_air_date:'2020-05-11'
          }))
        ),crew:[]}});
      }
      if(/\/(movie|tv)\/\d+\/external_ids$/.test(url.pathname))
        return route.fulfill({json:{imdb_id:'tt0000123'}});
      if(/\/(movie|tv)\/\d+\/keywords$/.test(url.pathname)){
        const keywords=[{id:987654,name:'faith'},{id:987655,name:'family ties'}];
        return route.fulfill({json:{keywords,results:keywords}});
      }
      if(url.pathname.endsWith('/search/keyword')){
        const query=url.searchParams.get('query').toLowerCase();
        return route.fulfill({json:{results:query==='gospel'?[{id:987654,name:'gospel'}]:[]}});
      }
      if(url.pathname.includes('/search/')){
        const query=url.searchParams.get('query');
        if(query==='Disconnected'||query==='Partial'&&url.pathname.endsWith('/person'))return route.abort('internetdisconnected');
        if(query==='Invalid credential')return route.fulfill({status:401,json:{}});
        if(query==='ZZ random')return route.fulfill({json:{results:[],total_pages:1}});
        if(query==='Inter')await new Promise(resolve=>setTimeout(resolve,500));
        const person=query==='Tom Cruise', tv=['The Good Doctor','Breaking Bad','Friends'].includes(query);
        return route.fulfill({json:{total_pages:1,results:[{id:12,media_type:url.pathname.split('/').pop(),
          title:query,name:query,original_language:query==='3 Idiots'?'hi':query==='Parasite'?'ko':'en',poster_path:'/9.svg'}]}});
      }
      if(url.searchParams.get('vote_average.gte')==='8'&&url.searchParams.get('with_genres')==='35'){
        const page=Number(url.searchParams.get('page'))||1;
        return route.fulfill({json:{total_pages:5,results:Array.from({length:20},(_,index)=>({
          id:5000+page*20+index,title:'Filter title '+page+' '+index,original_language:'en',poster_path:'/6.svg'
        }))}});
      }
      if(url.pathname.includes('/trending/person/'))return route.fulfill({json:{total_pages:1,results:[{id:35,name:'Trending person',profile_path:'/15.svg'}]}});
      if(url.pathname.includes('/genre/'))return route.fulfill({json:{genres:[{id:35,name:'Comedy'},{id:18,name:'Drama'},url.pathname.includes('/tv/')?{id:10759,name:'Action & Adventure'}:{id:12,name:'Adventure'}]}});
      if(url.pathname.includes('/collection/'))return route.fulfill({json:{parts:[
        {id:201,title:'Franchise premiere',release_date:'2001-01-01',poster_path:'/4.svg',backdrop_path:'/14.svg'}
      ]}});
      if(/\/(movie|tv)\/\d+\/watch\/providers$/.test(url.pathname)){
        const offers={flatrate:[{provider_id:8},{provider_id:9},{provider_id:350}],rent:[{provider_id:10}]};
        return route.fulfill({json:{results:{US:offers,IN:offers,GB:offers}}});
      }
      if(url.pathname.includes('watch/providers'))return route.fulfill({json:{results:[{provider_id:8,provider_name:'Netflix',logo_path:'/8.svg'},{provider_id:9,provider_name:'Amazon Prime Video',logo_path:'/9.svg'}]}});
      if(url.pathname.endsWith('/find/tt0000124'))return route.fulfill({json:{tv_results:[{id:124,original_language:'en'}]}});
      if(url.pathname.endsWith('/tv/124'))return route.fulfill({json:{id:124,name:'Watched fixture series',
        original_language:'en',external_ids:{imdb_id:'tt0000124'},seasons:[{season_number:1}]}});
      if(url.pathname.endsWith('/tv/124/season/1'))return route.fulfill({json:{episodes:[1,2,3,4,5].map(episode=>({
        episode_number:episode,air_date:'2020-01-01',name:'Episode '+episode}))}});
      if(url.pathname.includes('/find/'))return route.fulfill({json:{movie_results:url.pathname.endsWith('/tt0000123')?[{id:12,original_language:'hi'}]:[],tv_results:[]}});
      if(url.pathname.endsWith('/movie/12'))return route.fulfill({json:{id:12,original_language:'hi',
        release_dates:{results:[{iso_3166_1:'US',release_dates:[{release_date:future}]}]}}});
      if(url.searchParams.get('append_to_response')==='release_dates')return route.fulfill({json:{
        release_dates:{results:[{iso_3166_1:'US',release_dates:[{release_date:recent,type:3}]}]}}});
      if(/\/tv\/\d+$/.test(url.pathname))return route.fulfill({json:{
        last_episode_to_air:{air_date:recent},next_episode_to_air:{air_date:future,season_number:1,episode_number:2}}});
      if(url.pathname.endsWith('/movie/201'))return route.fulfill({json:{id:201,runtime:115}});
      if(url.pathname.endsWith('/movie/310'))return route.fulfill({json:{id:310,runtime:88}});
      if(url.searchParams.get('with_genres')==='35'&&url.searchParams.get('page')==='2'){
        return route.fulfill({json:{total_pages:2,results:[
          {id:810,title:'Second page title',name:'Second page title',original_language:'en',poster_path:'/10.svg',genre_ids:[35],
          release_date:'2020-01-01',first_air_date:'2020-01-01'}
        ]}});
      }
      return route.fulfill({json:{total_pages:2,results:[
        {id:201,title:'Eligible English title',original_language:'en',poster_path:'/a.svg',release_date:url.searchParams.has('release_date.gte')?future:'2020-01-01',first_air_date:'2020-01-01'},
        {id:202,title:'Excluded Hindi title',original_language:'hi',poster_path:'/b.svg',release_date:url.searchParams.has('release_date.gte')?future:'2020-01-01',first_air_date:'2020-01-01'},
        ...Array.from({length:9},(_,index)=>({id:310+index,title:'English fixture '+(index+1),name:'English fixture '+(index+1),
          original_language:'en',genre_ids:[35,18],backdrop_path:'/10'+index+'.svg',poster_path:'/'+index+'.svg',release_date:url.searchParams.has('release_date.gte')?future:'2020-01-01',first_air_date:'2020-01-01'}))
      ]}});
    });
    await page.addInitScript(()=>{
      localStorage.setItem('lite66:piPhoneSetupShown','true');
      localStorage.setItem('liteTmdbKey','11111111111111111111111111111111');
      const library=[{_id:'tt0000123',type:'movie',name:'Personal Hindi film',piOriginalLanguage:'hi',piLiked:true,
        poster:'https://image.tmdb.org/t/p/w342/a.svg',piWatched:true,piWatchedAt:'2025-07-01',piPlayback:{video:'tt0000123',started:1751414400000,sequence:1,session:'fixture-rewatch',replay:true},state:{video_id:'tt0000123',timeOffset:140000,duration:240000,lastWatched:'2025-07-03'}},
        {_id:'tt0000124',type:'series',name:'Watched fixture series',
          piEpisodes:{'tt0000124:1:2':false},state:{video_id:'tt0000124:1:4',timeOffset:36000,duration:140000,lastWatched:'2025-07-04',timesWatched:1}},
        ...Array.from({length:25},(_,index)=>({_id:'tt'+(30000+index),type:'movie',name:'Older watched title '+index,
          removed:true,temp:true,piWatched:true,state:{lastWatched:'2012-03-03'}}))];
      window.fixtureLibrary=library;
      window.fixtureReconcileCalls=0;
      const settings={libraryGet:library,addonsGet:[],tmdbGet:{key:'11111111111111111111111111111111'}};
      Object.defineProperty(window,'webkit',{value:{messageHandlers:{
        piData:{postMessage({id,action,value}){setTimeout(()=>{
          if(action==='libraryGetOne')return window.__piReply(id,library.filter(row=>row._id===value),'');
          if(action==='libraryPut'){
            value.forEach(row=>{
              const index=library.findIndex(existing=>existing._id===row._id);
              if(index>=0)library[index]=row;else library.push(row);
            });
            return window.__piReply(id,true,'');
          }
          if(action==='libraryReconcile'){
            const index=library.findIndex(row=>row._id===value.expected._id);
            if(index<0||JSON.stringify(library[index])!==JSON.stringify(value.expected))return window.__piReply(id,null,'Changed after preview');
            library[index]=value.row;window.fixtureReconcileCalls++;return window.__piReply(id,true,'');
          }
          if(action==='journalPut'||action==='journalGet'){
            const data=JSON.parse(localStorage.getItem('fixtureJournal')||'{}');
            if(action==='journalPut'){
              value.forEach(row=>{data[row.id]=row;});
              localStorage.setItem('fixtureJournal',JSON.stringify(data));
              return window.__piReply(id,true,'');
            }
            const rows=Object.values(data).filter(row=>!row.deleted&&!(data[row.session]||{}).deleted);
            return window.__piReply(id,rows.slice(value,value+120),'');
          }
          if(action==='libraryGet'&&localStorage.getItem('fixtureHoldHomeLibrary')){
            window.fixtureReleaseHomeLibrary=()=>window.__piReply(id,library,'');
            return;
          }
          window.__piReply(id,action==='posterThumbnail'?value:settings[action]||{},'');
        },0);}},
        stremioMedia:{postMessage(){}},stremioAPI:{postMessage(){throw new Error('Legacy account bridge called');}}
      }}});
    });
    await page.goto('https://fixture.test/');
    const capture=async name=>{if(process.env.PI_CAPTURE_DIR)await page.screenshot({path:process.env.PI_CAPTURE_DIR+'/pixa71-'+name+'.png',fullPage:name==='home'});};
    await page.locator('#homeCatalogs .piMediaCard').first().waitFor();
    if(process.env.PI_TIMINGS)console.log('First Home card observed (browser fixture ms): '+await page.evaluate(()=>Math.round(performance.now())));

    await page.locator('#homeCatalogs').getByRole('button',{name:'Netflix',exact:true}).waitFor();
    const homeHeadings=await page.locator('#homeCatalogs h2').allTextContents();
    assert.deepEqual(homeHeadings.slice(0,2),['Picks of the Day','Your Next Watch']);
    const picks=page.locator('#homeCatalogs [data-shelf="Picks of the Day"] .piMediaCard');
    await picks.first().waitFor();
    assert.equal(await picks.count(),10);
    await page.locator('#featuredHome').waitFor({state:'hidden'});
    assert.equal(await page.locator('#featuredHome').textContent(),'');
    async function portrait(card){
      const frame=card.locator('.piArtFrame');
      await frame.waitFor();
      const bounds=await frame.evaluate(node=>({width:node.offsetWidth,height:node.offsetHeight}));
      assert.ok(Math.abs(bounds.width*1.5-bounds.height)<2,JSON.stringify(bounds));
      assert.equal(await card.getAttribute('title'),null);
    }
    const firstPick=picks.first();
    await portrait(firstPick);
    await firstPick.scrollIntoViewIfNeeded();
    await page.waitForTimeout(550);
    assert.equal(await page.locator('.pixaQuickActions,.pixaDiscoveryLabel').count(),0);
    assert.equal(homeHeadings.at(-1),'Watch History');
    assert.equal(await page.locator('#homeCatalogs button[aria-label^="Explore"]').count(),0);
    assert.ok(homeHeadings.length>6);
    await page.locator('#continueList .resumeCover').first().waitFor();
    const cover=await page.locator('#continueList .resumeCover').first().boundingBox();
    assert.ok(cover.width>cover.height);
    await page.evaluate(()=>window.scrollTo(0,0));
    await capture('home-all');
    await capture('continue-watching');
    assert.equal(await page.locator('#discoverNav').isVisible(),false);
    assert.equal(await page.getByRole('button',{name:'Search from Discover'}).count(),0);
    const modes=page.getByRole('group',{name:'Home content'});
    const choose=label=>modes.getByRole('button',{name:label,exact:true}).click();
    async function headerGeometry(){
      const logo=await page.locator('#brandHome').boundingBox();
      const controls=await modes.getByRole('button').evaluateAll(nodes=>nodes.map(button=>{
        const box=button.getBoundingClientRect();return {x:box.x,y:box.y,width:box.width,height:box.height};
      }));
      assert.equal(controls.length,3);
      assert.ok(controls.every(box=>box.y===controls[0].y&&box.width===controls[0].width&&box.height===controls[0].height));
      assert.ok(logo.y<controls[0].y+controls[0].height&&controls[0].y<logo.y+logo.height);
      assert.ok(controls[0].x>logo.x+logo.width);
    }
    await headerGeometry();
    assert.equal(await page.getByRole('heading',{name:'Smart Filters'}).count(),0);
    assert.equal(await page.getByRole('button',{name:/^Filter (Movies|TV Shows)$/}).count(),0);
    assert.equal(await modes.getByRole('button',{name:'All',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(new Set(await picks.evaluateAll(cards=>cards.map(card=>card.dataset.fixtureKind))).size,2);
    for(const [label,kind,shelf,other,remaining] of [
      ['Movies','movie','Browse by Genre','Browse TV Show Genres','Personal Hindi film'],
      ['TV Shows','tv','Browse by Genre','Browse Movie Genres','Watched fixture series']
    ]){
      await choose(label);
      await page.waitForFunction(()=>document.querySelectorAll('[data-shelf="Picks of the Day"] .piMediaCard').length===10);
      assert.deepEqual(Array.from(new Set(await picks.evaluateAll(cards=>cards.map(card=>card.dataset.fixtureKind)))),[kind]);
      assert.equal(await page.locator('#continueList .resumeCover').count(),1);
      assert.equal(await page.locator('#continueList .resumePlay').getAttribute('aria-label'),'Continue playing '+remaining);
      assert.equal(await page.locator('#homeCatalogs [data-shelf="'+other+'"]').count(),0);
      await capture('home-'+kind);
      await page.locator('#cwOpen').click();
      assert.equal(await page.locator('#cwVertical .cwVerticalRow strong').allTextContents().then(rows=>rows.join('')),remaining);
      await page.locator('#cwBack').click();
      const genre=await category('#homeCatalogs',shelf,'Comedy');
      const homeBounds=await firstPick.locator('.piArtFrame').evaluate(frame=>[frame.offsetWidth,frame.offsetHeight]);
      await genre.click();
      const results=page.locator('#pixaMacDestination .shelfRow').first();
      const poster=results.locator('.piMediaCard').first();
      await poster.waitFor();
      await portrait(poster);
      assert.equal(await poster.getAttribute('data-fixture-kind'),kind);
      assert.deepEqual(await poster.locator('.piArtFrame').evaluate(frame=>[frame.offsetWidth,frame.offsetHeight]),homeBounds);
      assert.equal(await results.evaluate(rail=>getComputedStyle(rail).overflowX),'auto');
      await capture('genre-'+kind);
      await results.evaluate(rail=>{rail.scrollLeft=rail.scrollWidth;rail.dispatchEvent(new Event('scroll'));});
      await results.getByRole('button',{name:'Second page title'}).waitFor();
      assert.equal(await results.getByRole('button',{name:'Second page title'}).count(),1);
      assert.equal(await page.locator('#pixaMacDestination .pixaSmartFilters').count(),0);
      assert.ok(await page.locator('#pixaMacDestination .homeShelf').count()>2);
      await page.getByRole('button',{name:'‹ Back',exact:true}).click();
      assert.equal(await modes.getByRole('button',{name:label,exact:true}).getAttribute('aria-pressed'),'true');
    }
    await choose('All');
    await modes.getByRole('button',{name:'Movies',exact:true}).evaluate(button=>{
      button.click();button.parentNode.querySelector('button:last-child').click();button.parentNode.firstChild.click();
    });
    await picks.first().waitFor();
    assert.equal(new Set(await picks.evaluateAll(cards=>cards.map(card=>card.dataset.fixtureKind))).size,2);
    const nextWatch=page.locator('#homeCatalogs [data-shelf="Your Next Watch"]');
    await nextWatch.evaluate(shelf=>shelf.scrollIntoView({block:'center'}));
    const nextPoster=nextWatch.locator('.piMediaCard').first();
    await nextPoster.waitFor();
    await portrait(nextPoster);
    await capture('home-personalised');
    assert.equal(await page.locator('#homeCatalogs [data-shelf="Your Next Watch"]').count(),1);
    await nextWatch.evaluate(node=>{window.fixturePublishedShelf=node;});
    await page.evaluate(()=>pixaFixture.learn());
    assert.equal(await nextWatch.evaluate(node=>node===window.fixturePublishedShelf),true);
    for(const [shelf,name,id] of [['Browse by Genre','Adventure','12'],['Browse by Genre','Action & Adventure','10759']]){
      await page.locator('#homeCatalogs [data-shelf="'+shelf+'"]').getByRole('button',{name,exact:true}).click();
      await page.locator('#pixaMacDestination h1').getByText(name,{exact:true}).waitFor();
      await page.locator('#pixaMacDestination .piMediaCard').first().waitFor();
      assert.ok(urls.some(url=>url.searchParams.get('with_genres')===id));
      await page.getByRole('button',{name:'‹ Back',exact:true}).click();
    }
    async function category(root,shelf,label){
      const button=page.locator(root+' [data-shelf="'+shelf+'"]').getByRole('button',{name:label,exact:true});
      await button.scrollIntoViewIfNeeded();
      await page.waitForFunction(({root,shelf,label})=>Array.from(document.querySelectorAll(
        root+' [data-shelf="'+shelf+'"] button')).some(node=>node.textContent===label&&node.querySelector('img')?.complete),{root,shelf,label});
      const style=await button.evaluate(node=>{
        const labelStyle=getComputedStyle(node),art=getComputedStyle(node.querySelector('img'));
        return [labelStyle.textAlign,labelStyle.alignItems,labelStyle.aspectRatio,art.opacity];
      });
      assert.equal(style[0],'center');
      return button;
    }
    await category('#homeCatalogs','Browse by Genre','Comedy');
    await capture('home-genres');
    await category('#homeCatalogs','Browse by Decade','1990–1999');
    await capture('home-decades');
    const watchedRail=page.locator('[data-shelf="Watch History"] .shelfRow');
    await page.evaluate(()=>document.querySelector('[data-shelf="Watch History"] .shelfRow').scrollIntoView());
    await watchedRail.locator('button').first().waitFor();
    assert.equal(await watchedRail.locator('button').count(),18);
    await watchedRail.evaluate(rail=>{rail.scrollLeft=rail.scrollWidth;rail.dispatchEvent(new Event('scroll'));});
    assert.ok(await watchedRail.locator('button').count()>=26);
    await page.evaluate(()=>window.scrollTo(0,0));
    const netflix=page.locator('#homeCatalogs').getByRole('button',{name:'Netflix',exact:true});
    await netflix.scrollIntoViewIfNeeded();
    await capture('provider-tiles');
    await netflix.click();
    await page.locator('#pixaMacDestination h1').getByText('Netflix',{exact:true}).waitFor();
    await page.locator('#pixaMacDestination .piMediaCard').first().waitFor();
    await capture('provider');
    const tags=page.locator('.pixaProviderTags');
    await tags.getByRole('button',{name:'faith',exact:true}).click();
    await page.locator('#pixaMacDestination [data-shelf="Movies"] .piMediaCard').first().waitFor();
    await page.locator('#pixaMacDestination [data-shelf="TV Shows"] .piMediaCard').first().waitFor();
    assert.ok(urls.some(url=>url.searchParams.get('watch_region')==='US'&&
      url.searchParams.get('with_watch_providers')==='8'&&url.searchParams.get('with_keywords')==='987654'));
    await tags.getByRole('button',{name:'faith',exact:true}).click();
    await page.locator('#pixaMacDestination [data-shelf="Popular · Movies"] .piMediaCard').first().waitFor();

        await choose('TV Shows');
    await page.locator('#pixaMacDestination .piMediaCard').first().waitFor();
    assert.equal(await page.locator('#pixaMacDestination .piMediaCard[data-fixture-kind="movie"]').count(),0);
    await choose('All');
    await page.getByRole('button',{name:'‹ Back',exact:true}).click();
    await page.locator('#homeCatalogs').getByRole('button',{name:'Amazon Prime Video',exact:true}).click();
    await page.locator('#pixaMacDestination h1').getByText('Amazon Prime Video',{exact:true}).waitFor();
    await page.locator('#pixaMacDestination .piMediaCard').first().waitFor();
    await capture('prime-video');
    await page.getByRole('button',{name:'‹ Back',exact:true}).click();
    const upcoming=page.locator('#discoverMovies .discoverCard').first();
    await page.locator('#discoverHighlights').scrollIntoViewIfNeeded();
    await upcoming.waitFor();
    const homeTags=page.locator('#pixaTagSelect');
    await homeTags.locator('option[value="987654"]').waitFor({state:'attached'});
    await homeTags.selectOption('search');
    await page.locator('#pixaGlobalTags').getByRole('button',{name:'faith',exact:true}).waitFor();
    await page.locator('#homeSearch').fill('gospel movies');
    await page.locator('#pixaGlobalTags').getByRole('button',{name:'gospel',exact:true}).click();
    await page.locator('#pixaMacDestination h1').getByText('gospel',{exact:true}).waitFor();
    await page.locator('#pixaMacDestination [data-shelf="Movies"] .piMediaCard').first().waitFor();
    await page.locator('#pixaMacDestination .pixaBack').click();
    await page.locator('#homeNav').click();
    if(process.env.PLATFORM==='ipad'){
      const header=await page.locator('header.pixaIPadHomeHeader').boundingBox();
      assert.ok(Math.abs(header.x)<2&&Math.abs(header.width-768)<2,JSON.stringify(header));
    }

    await page.locator('#discoverMovieRows').evaluate(rail=>{rail.scrollLeft=rail.scrollWidth;rail.dispatchEvent(new Event('scroll'));});
    await page.waitForFunction(()=>document.querySelectorAll('#discoverMovies .discoverCard').length>0);
    await capture('unified-highlights');
    const decade=await category('#homeCatalogs','Browse by Decade','1990–1999');
    await decade.click();
    await page.locator('#pixaMacDestination .piMediaCard').first().waitFor();
    const decadePage=page.locator('#pixaMacDestination');
    const decadeYear=decadePage.getByRole('combobox',{name:'Year',exact:true});
    const decadeGenre=decadePage.getByRole('combobox',{name:'Genre',exact:true});
    assert.equal(await decadeYear.locator('option').count(),11);
    await decadeYear.selectOption('1993');
    await Promise.all([
      page.waitForResponse(response=>{
        const query=new URL(response.url()).searchParams;
        return query.get('with_genres')==='35'&&
          ['primary_release_date.gte','first_air_date.gte'].some(field=>query.get(field)==='1993-01-01');
      }),
      decadeGenre.selectOption('35')
    ]);
    await decadeGenre.selectOption('');
    await decadeYear.selectOption('');
    await capture('decade-catalogue');
    await choose('TV Shows');
    await page.waitForFunction(()=>{const cards=[...document.querySelectorAll('#pixaMacDestination .piMediaCard')];return cards.length&&cards.every(card=>card.dataset.fixtureKind==='tv');});
    await page.getByRole('button',{name:'‹ Back',exact:true}).click();
    await choose('All');
    await page.getByRole('button',{name:'Harry Potter',exact:true}).click();
    await page.getByRole('heading',{name:'Main Franchise Movies'}).waitFor();
    await portrait(page.locator('#pixaMacDestination .piMediaCard').first());
    await capture('collection');
    await page.getByRole('button',{name:'‹ Back',exact:true}).click();
    const runtime=page.locator('#homeCatalogs .homeShelf[data-shelf="Movies Under 90 Minutes"]');
    await runtime.scrollIntoViewIfNeeded();
    await runtime.getByRole('button',{name:'English fixture 1',exact:true}).waitFor();
    assert.equal(await runtime.getByRole('button',{name:'Eligible English title',exact:true}).count(),0);
    assert.ok(urls.some(url=>url.searchParams.get('watch_region')==='US'&&url.searchParams.get('with_watch_providers')==='8'));
    await page.locator('#libNav').evaluate(button=>button.click());
    await page.locator('#libPanel').getByRole('button',{name:'Personal Hindi film'}).first().waitFor();
    await capture('library');
    await page.getByRole('button',{name:'Explore Added to Library'}).click();
    await page.locator('#libraryresults').waitFor();
    await capture('expanded-saved');
    await page.getByRole('button',{name:'‹ Back to Library'}).click();
    await page.getByRole('button',{name:'Liked',exact:true}).click();
    await page.getByRole('heading',{name:'Liked Movies',exact:true}).waitFor();
    await capture('liked');
    await page.getByRole('button',{name:'Release Calendar',exact:true}).click();
    await page.locator('#pixaCalendar').getByRole('button',{name:/Personal Hindi film/}).waitFor();
    await capture('calendar');
    await page.evaluate(()=>{pixaFixture.show('settings');pixaFixture.content();});
    await page.getByLabel('Catalogue region').waitFor();
    assert.equal(await page.getByLabel('Catalogue region').inputValue(),'US');
    await capture('preferences');
    await page.locator('#libNav').evaluate(button=>button.click());
    await page.getByRole('button',{name:'Liked',exact:true}).click();
    await page.getByRole('button',{name:'Search Library',exact:true}).click();
    await page.getByLabel('Search Library section').fill('hindi');
    await page.locator('.pixaPersonalSearch').getByRole('button',{name:'Personal Hindi film'}).waitFor();
    await capture('library-search');
    await page.getByRole('button',{name:'Search Library',exact:true}).click();
    assert.equal(await page.locator('.pixaPersonalSearch').isVisible(),false);
    await page.locator('#homeSearchToggle').evaluate(button=>button.click());
    const input=page.locator('#homeSearch'), searchStatus=page.locator('#homeSearchResults .homeShelf').first();
    await page.getByRole('heading',{name:'People',exact:true}).waitFor();
    assert.equal(await page.locator('#liteSearchSegments').isVisible(),false);
    for(const query of ['Jack','Stick','Shrinking','The Big Bang Theory','Tom Cruise','Christopher Nolan','3 Idiots','Parasite','Inter']){
      await input.fill(query);
      await page.locator('#homeSearchResults').getByRole('button',{name:query,exact:true}).first().waitFor();
    }
    await input.fill('Interstellar');
    await page.locator('#homeSearchResults').getByRole('button',{name:'Interstellar',exact:true}).first().waitFor();
    await capture('search-results');
    await input.fill('Partial');
    await searchStatus.getByRole('button',{name:'Partial',exact:true}).waitFor();
    await page.locator('#homeSearchResults .homeShelf').filter({has:page.getByRole('heading',{name:'People',exact:true})}).getByRole('button',{name:'Retry',exact:true}).waitFor();
    await input.fill('');
    await page.getByRole('heading',{name:'People',exact:true}).waitFor();
    await page.getByRole('button',{name:'Trending person',exact:true}).waitFor();
    await capture('search-default');
    await input.fill('ZZ random');
    await page.waitForFunction(()=>document.querySelectorAll('#homeSearchResults .homeShelf:not(#pixaGlobalTags) p').length===3&&Array.from(document.querySelectorAll('#homeSearchResults .homeShelf:not(#pixaGlobalTags) p')).every(p=>p.textContent==='No matches'));
    await page.locator('#pixaGlobalTags').getByText('No matching tags',{exact:true}).waitFor();
    await capture('search-no-results');
    for(const [query,message] of [['Disconnected','Search could not connect'],['Invalid credential','TMDB authentication failed']]){
      await input.fill(query);
      await searchStatus.getByText(message,{exact:false}).waitFor();
      await searchStatus.getByRole('button',{name:'Retry',exact:true}).waitFor();
    }
    await capture('search-error');
    await page.evaluate(()=>{window.fixtureOriginalSend=window.XMLHttpRequest.prototype.send;window.XMLHttpRequest.prototype.send=function(){setTimeout(()=>this.ontimeout(),10);};});
    await input.fill('timed out');
    await searchStatus.getByText('Search timed out.',{exact:false}).waitFor();
    await page.evaluate(()=>{window.XMLHttpRequest.prototype.send=function(){throw new Error('fixture send failure');};});
    await input.fill('cannot start');
    await searchStatus.getByText('Search could not start.',{exact:false}).waitFor();
    await page.evaluate(()=>{window.XMLHttpRequest.prototype.send=window.fixtureOriginalSend;});
    await page.setViewportSize({width:1024,height:768});
    await page.locator('#homeNav').evaluate(button=>button.click());
    await picks.first().waitFor();
    await page.evaluate(()=>window.scrollTo(0,0));
    await headerGeometry();
    await capture('home-landscape');
    for(const shelf of ['Browse by Genre','Browse by Decade','Collections']){
      const rail=page.locator('#homeCatalogs [data-shelf="'+shelf+'"] .shelfRow');
      await rail.first().waitFor();
      const rects=await rail.locator('.pixaCategoryCard').evaluateAll(cards=>cards.map(card=>[card.offsetWidth,card.offsetHeight]));
      assert.ok(rects.length>0&&rects.every(rect=>rect[0]===190&&rect[1]===76));
      assert.equal(await rail.evaluate(node=>getComputedStyle(node).overflowX),'auto');
    }
    const previous=await page.locator('#homeCatalogs').evaluate(node=>{
      window.fixtureHomeShell=node.firstChild;
      return window.scrollY;
    });
    await page.locator('#libNav').evaluate(button=>button.click());
    await page.locator('#homeNav').evaluate(button=>button.click());
    assert.equal(await page.locator('#homeCatalogs').evaluate(node=>node.firstChild===window.fixtureHomeShell),true);
    assert.ok(Math.abs(await page.evaluate(()=>window.scrollY)-previous)<5);
    assert.equal(await page.evaluate(()=>window.pixaFixture.warm()),777);
    const retained = await firstPick.locator('img').evaluate(async image=>{
      const rail=image.closest('.shelfRow');
      const source=image.getAttribute('src');
      const viewport=window.scrollY;
      const horizontal=rail.scrollLeft;
      for(let pass=0;pass<30;pass++){
        window.scrollTo(0,document.body.scrollHeight);
        await new Promise(resolve=>requestAnimationFrame(resolve));
        window.scrollTo(0,viewport);
        if(pass<20){
          rail.scrollLeft=rail.scrollWidth;
          await new Promise(resolve=>requestAnimationFrame(resolve));
          rail.scrollLeft=horizontal;
        }
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if(!source||image.getAttribute('src')!==source||!image.isConnected)return false;
      }
      return true;
    });
    assert.equal(retained,true,'A production Home poster retains its source across repeated scrolls');
    const stableFilmography = await page.evaluate(async ()=>{
      const modal=document.createElement('div');
      modal.className='actorPanel';
      modal.style.cssText='position:fixed;top:45px;left:0;width:560px;height:420px;overflow:auto;z-index:100000';
      const titles=document.createElement('div');
      titles.className='actorTitles';
      modal.appendChild(titles);document.body.appendChild(modal);
      const frame=document.createElement('span');
      frame.className='piArtFrame';
      const card=document.createElement('button');
      card.className='actorTitle';card.appendChild(frame);titles.appendChild(card);
      const poster=document.createElement('img');frame.appendChild(poster);
      const spacer=document.createElement('div');
      spacer.style.height='5000px';titles.appendChild(spacer);
      try {
        await new Promise((resolve,reject)=>{
          poster.onload=resolve;poster.onerror=reject;
          poster.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="3000"/>');
        });
        poster.pixaArtURL='https://image.tmdb.org/t/p/w342/actor-retention.svg';
        pixaIPad.track(poster);
        const source=poster.getAttribute('src');
        for(let pass=0;pass<10;pass++){
          modal.scrollTop=4200;
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          pixaIPad.trimArtwork(false);
          modal.scrollTop=0;
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if(poster.getAttribute('src')!==source||poster.getBoundingClientRect().height<150)return false;
        }
        return true;
      } finally {modal.remove();pixaIPad.trimArtwork(false);}
    });
    assert.equal(stableFilmography,true,'Filmography poster retains its source and dimensions over ten scroll round trips');
    const reclaimed=await page.evaluate(()=>new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(new Error('Artwork fixture did not load.')),3500);
      const image=document.createElement('img');
      image.style.cssText='position:absolute;top:200000px;width:100px;height:150px';
      document.body.appendChild(image);
      image.addEventListener('load',()=>{
        clearTimeout(timeout);
        image.pixaArtURL='https://image.tmdb.org/t/p/w342/fixture.svg';
        pixaIPad.track(image);
        pixaIPad.trimArtwork(true);
        const evicted=!image.hasAttribute('src');
        image.remove();resolve(evicted);
      },{once:true});
      image.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"/>');
    }));
    assert.equal(reclaimed,true);
    if(await page.evaluate(()=>!!pixaFixture.presentation())){
      await picks.first().click();
      const castPhoto=page.locator('#detail .castCard img').first();
      await castPhoto.click();
      await page.locator('.pixaCastPage').getByRole('heading',{name:'Jim Parsons'}).waitFor();
      assert.equal(await page.locator('#homePanel').isVisible(),false,'Centered title must not leave inert Home behind the cast page');
      await page.locator('.pixaCastPage').getByRole('button',{name:'Close filmography'}).click();
      await page.locator('#detail .detailBack').click();
      await picks.nth(1).click();
      await page.locator('#detail .detailBack').click();
      for(const [index,actor] of ['Jim Parsons','Kaley Cuoco','Jason Bateman','Freddie Highmore'].entries()){
        await page.evaluate(({actor,index})=>pixaFixture.cast(actor,index+1),{actor,index});
        const cast=page.locator('.pixaCastPage');
        await cast.getByRole('heading',{name:actor}).waitFor();
        assert.equal(await cast.locator('.pixaCastPoster').count(),48);
        await cast.getByRole('button',{name:'Show more titles'}).first().click();
        await cast.getByRole('button',{name:'Show more titles'}).last().click();
        assert.equal(await cast.locator('.pixaCastPoster').count(),96);
        if(index===0){
          const poster=cast.locator('.pixaCastPoster img').first();
          await poster.evaluate(image=>image.scrollIntoView({block:'center'}));
          await page.waitForFunction(()=>{const image=document.querySelector('.pixaCastPoster img');return image&&image.complete&&image.naturalHeight>0;});
          const expectedHeight=process.env.PLATFORM==='iphone'?162:189;
          assert.equal(await poster.evaluate(image=>image.getBoundingClientRect().height),expectedHeight);
          const immutable=await poster.evaluate(async (image,expectedHeight)=>{
            const start=window.scrollY,source=image.getAttribute('src');
            for(let trip=0;trip<30;trip++){
              window.scrollTo(0,document.body.scrollHeight);
              await new Promise(resolve=>requestAnimationFrame(resolve));
              window.scrollTo(0,start);
              await new Promise(resolve=>requestAnimationFrame(resolve));
              if(image.getAttribute('src')!==source||image.getBoundingClientRect().height!==expectedHeight)return false;
            }
            return true;
          },expectedHeight);
          assert.equal(immutable,true);
          await capture('cast-document-flow');
          await cast.locator('.pixaCastPoster').first().click();
          await page.locator('#detail .detailBack').waitFor();
          await page.locator('#detail .detailBack').click();
          await cast.getByRole('heading',{name:actor}).waitFor();
          assert.equal(await cast.locator('.pixaCastPoster').count(),96);

        }
        await cast.getByRole('button',{name:'Close filmography'}).click();
        assert.equal(await cast.count(),0);
      }
      console.log('Document-flow filmography fixture: four 106-credit profiles, pagination, and 30 scroll round trips.');
    }
    const hasJournal=await page.evaluate(()=>{
      const host=document.createElement('section');host.id='fixtureJournalUI';document.body.appendChild(host);
      if(!pixaFixture.journal(host)){host.remove();return false;}
      for(let episode=1;episode<=5;episode++){
        const rec={account:'pi-local-v1',item:'tt0000124',video:'tt0000124:1:'+episode,mediaType:'series',titleMeta:{name:'Session fixture'}};
        pixaFixture.record(rec,10,200,false);
        pixaFixture.record(rec,199,200,true);
        pixaFixture.record(rec,199,200,true);
      }
      pixaFixture.endJournal();
      pixaFixture.record({account:'pi-local-v1',item:'tt0000124',video:'tt0000124:1:1',mediaType:'series',titleMeta:{name:'Session fixture'}},42,200,false);
      return true;
    });
    if(hasJournal){
      await page.waitForFunction(()=>Object.keys(JSON.parse(localStorage.getItem('fixtureJournal')||'{}')).length===6);
      await page.evaluate(()=>pixaFixture.journal(document.querySelector('#fixtureJournalUI')));
      const sessions=page.locator('#fixtureJournalUI details');
      await sessions.nth(1).waitFor();
      assert.equal(await sessions.count(),2);
      assert.equal(await page.locator('#fixtureJournalUI progress[value="100"]').count(),5);
      const before=await page.locator('#continueList .resumeCover').count();
      page.once('dialog',dialog=>dialog.accept());
      await sessions.first().locator('summary').click();
      await sessions.first().getByRole('button',{name:'Delete session'}).click();
      await page.waitForFunction(()=>document.querySelectorAll('#fixtureJournalUI details').length===1);
      assert.equal(await page.locator('#continueList .resumeCover').count(),before);
      console.log('Journal fixture verified five episodes in one session, a separate rewatch and isolated session deletion.');
    }
    const snapshot=await page.evaluate(()=>JSON.parse(localStorage.getItem('pixaIPadDiscoverySnapshotV1')));
    assert.ok(Object.keys(snapshot.entries).some(key=>key.startsWith('picks:all')));
    await page.evaluate(()=>{
      const key='pixaIPadDiscoverySnapshotV1';
      const older=JSON.parse(localStorage.getItem(key));older.period--;
      localStorage.setItem(key,JSON.stringify(older));
    });
    offline=true;
    if(process.env.PLATFORM==='ipad'){
      await page.evaluate(()=>localStorage.setItem('fixtureHoldHomeLibrary','1'));
    }
    await page.reload();
    await picks.first().waitFor();
    if(process.env.PLATFORM==='ipad'){
      await page.waitForFunction(()=>typeof window.fixtureReleaseHomeLibrary==='function');
      await picks.first().evaluate(card=>{window.fixtureCachedPick=card;});
      await page.evaluate(()=>{
        localStorage.removeItem('fixtureHoldHomeLibrary');
        window.fixtureReleaseHomeLibrary();
      });
    }
    await page.locator('#continueList .resumeCover').first().waitFor();
    assert.equal(await page.locator('#homeNav').isEnabled(),true);
    if(process.env.PLATFORM==='ipad'){
      assert.equal(await picks.first().evaluate(card=>card===window.fixtureCachedPick),true);
      console.log('Cached iPad Home appeared before the local database answered and retained existing cards.');
    }
    console.log('Offline Home restored daily picks and local Continue Watching.');
    if(process.env.PI_TIMINGS)console.log('Offline Picks and Continue Watching observed (browser fixture ms): '+await page.evaluate(()=>Math.round(performance.now())));
    if(await page.evaluate(()=>!!pixaFixture.presentation())){
      const hydrated=await page.evaluate(()=>pixaFixture.presentation());
      assert.ok(hydrated.seeded>0);
      assert.ok(await page.locator('[data-shelf="Your Next Watch"] .piMediaCard').count()>0);
      console.log('Prepared shelf restoration (browser fixture): '+JSON.stringify(hydrated));
    }

    const manualMarks=await page.evaluate(async()=>{
      const id='tt8191001', media={id,type:'series',name:'Manual marks fixture'};
      const ids=[1,2,3].map(index=>id+':1:'+index);
      const before=localStorage.getItem('fixtureJournal');
      const marked=await pixaFixture.mark(media,ids,ids.slice(0,2),true);
      const unmarked=await pixaFixture.mark(media,ids,[ids[1]],false);
      const row=fixtureLibrary.find(entry=>entry._id===id);
      return {marked,unmarked,first:row.piEpisodes[ids[0]],second:row.piEpisodes[ids[1]],
        history:(row.piHistory||[]).length,journalUnchanged:before===localStorage.getItem('fixtureJournal')};
    });
    assert.deepEqual(manualMarks,{marked:true,unmarked:true,first:true,second:false,history:0,journalUnchanged:true});
    const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem('pixaIPadDiscoverySnapshotV1')));
    const pickKey=Object.keys(snapshot.entries).find(key=>key.startsWith('picks:all'));
    assert.ok(persisted.entries[pickKey]||(persisted.fallback||{})[pickKey]);
    assert.equal(await picks.count(),10);
    await page.evaluate(()=>{
      const item='tt8191000';
      const episode=item+':10:2', next=item+':10:3';
      fixtureLibrary.push({_id:item,name:'Credits handoff fixture',type:'series',removed:true,temp:false,
        piEpisodes:{[item+':10:1']:true},state:{video_id:episode,timeOffset:1300000,duration:1350000,
          watched:'unreadable-legacy-order',timesWatched:1}});
      pixaFixture.completeFixture({account:'pi-local-v1',item,video:episode,mediaType:'series',
        started:Date.now()-60000,titleMeta:{name:'Credits handoff fixture'},watchIds:[],releasedIds:[]},next);
    });
    await page.waitForFunction(()=>fixtureLibrary.some(row=>row._id==='tt8191000'&&row.state.video_id==='tt8191000:10:3'));
    const handoff=await page.evaluate(()=>fixtureLibrary.find(item=>item._id==='tt8191000'));
    assert.equal(handoff.state.timeOffset,1);
    assert.equal(handoff.state.watched,'unreadable-legacy-order');
    assert.equal(handoff.piEpisodes['tt8191000:10:1'],true);
    assert.equal(handoff.piEpisodes['tt8191000:10:2'],true);
    assert.equal(handoff.temp,true);
    await page.locator('#continueList button[aria-label="Continue playing Credits handoff fixture"]').waitFor();
    console.log('Credits handoff kept legacy history and queued the known next episode in Continue Watching.');
    if(process.env.PLATFORM==='iphone'){
      await page.setViewportSize({width:393,height:852});
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.locator('#homeNav').waitFor();
      const controls=page.getByRole('group',{name:'Home content'});
      await headerGeometry();
      const dock=await page.locator('#liteMainNav').boundingBox();
      assert.ok(dock.y>750&&dock.y+dock.height<=852);
      await page.locator('#liteMainNav [aria-label="Downloads"]').waitFor();
      const geometry=await page.evaluate(()=>{
        function dimensions(selector){return [...document.querySelectorAll(selector)].slice(0,2).map(el=>{
          const b=el.getBoundingClientRect();return [b.x,b.width,b.height];
        });}
        return {posters:dimensions('[data-shelf="Picks of the Day"] .piArtFrame'),resume:dimensions('#continueList .resumeCover')};
      });
      assert.deepEqual(geometry.posters.map(box=>box.slice(1)),[[108,162],[108,162]]);
      assert.equal(Math.round(geometry.posters[1][0]-geometry.posters[0][0]),118);
      assert.deepEqual(geometry.resume[0].slice(1),[270,152]);
      assert.equal(Math.round(geometry.resume[1][0]-geometry.resume[0][0]),280);
      await controls.getByRole('button',{name:'Movies',exact:true}).click();
      await page.waitForFunction(()=>document.querySelectorAll('[data-shelf="Picks of the Day"] .piMediaCard').length===10);
      assert.ok(await page.locator('#continueList').isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await capture('iphone-portrait');
      for(const width of [320,393,430]){
        await page.setViewportSize({width,height:852});
        await page.evaluate(()=>pixaFixture.cast('Johnny Galecki',1));
        const cast=page.locator('.pixaCastPage');
        await cast.locator('.pixaCastPoster').first().waitFor();
        const layout=await cast.evaluate(page=>{
          const grid=page.querySelector('.pixaCastGrid');
          const cards=[...grid.children].slice(0,4).map(card=>card.getBoundingClientRect());
          const bounds=grid.getBoundingClientRect(),frame=page.getBoundingClientRect();
          return {
            columns:cards[0].top===cards[1].top&&cards[1].top===cards[2].top&&cards[3].top>cards[2].top,
            centered:Math.abs(bounds.left+bounds.right-frame.left-frame.right)<2,
            portrait:Math.abs(cards[0].height-cards[0].width*1.5)<2,
            fits:bounds.left>=0&&bounds.right<=innerWidth
          };
        });
        assert.deepEqual(layout,{columns:true,centered:true,portrait:true,fits:true});
        await cast.getByRole('button',{name:'Close filmography'}).click();
        await picks.first().click();
        const actions=page.locator('#detail .heroActions');
        await actions.waitFor();
        await actions.evaluate(row=>{
          row.textContent='';
          const resume=document.createElement('button');
          resume.className='heroResume';
          resume.textContent='Resume S1 E4 · 19:45';
          row.appendChild(resume);
          pixaFixture.renderResume(resume);
          for(const name of ['libraryIcon','heroDownload','piCircle','piCircle']){
            const button=document.createElement('button');
            button.className=name;
            button.textContent='•';
            row.appendChild(button);
          }
          document.body.classList.add('compactTitleActions');
        });
        const resume=actions.locator('.heroResume');
        assert.match(await resume.getAttribute('aria-label'),/^Resume S1 E4/);
        assert.match(await resume.getAttribute('class'),/pixaCompactEpisodeResume/);
        assert.equal(await page.locator('#liteMainNav').isVisible(),false);
        assert(await resume.evaluate(button=>{
          const top=button.getBoundingClientRect().top;
          return [...button.parentElement.querySelectorAll('button')].filter(el=>el.offsetWidth>0)
            .every(el=>Math.abs(el.getBoundingClientRect().top-top)<3);
        }));
        await page.locator('#detail .detailBack').click();
        await page.locator('#liteMainNav').waitFor();
      }

    }
    assert.deepEqual(legacyRequests,[]);
    assert.deepEqual(errors,[]);
    console.log(process.env.PLATFORM+': native discovery shell, provider region and language filter, unrestricted personal library and release calendar passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
