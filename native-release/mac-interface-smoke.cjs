const assert=require('node:assert/strict');
const fs=require('node:fs');
const {webkit, chromium}=require('playwright-core');
(async()=>{
  const browser=process.env.PW_ENGINE==='webkit'?await webkit.launch():
    await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  try {
    const sizes={ipad:[1024,768],iphone:[393,852],mac:[1100,700]};
    const [width,height]=sizes[process.env.PLATFORM];
    const page=await browser.newPage({viewport:{width,height}});
    const errors=[],urls=[];
    page.on('pageerror',error=>errors.push(error.message));
    const document=fs.readFileSync(process.argv[2],'utf8').replace('var saved=piProfile;',
      'window.pixaFixture={show:show,content:function(){settingsPage(settingsCards.indexOf(pixaContent));}};var saved=piProfile;');
    const future=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
    const recent=new Date(Date.now()-4*86400000).toISOString().slice(0,10);
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.hostname==='fixture.test'){
        if(url.pathname.endsWith('/PixaMacIcon.png'))return route.fulfill({contentType:'image/png',
          path:require('node:path').join(require('node:path').dirname(process.argv[2]), 'PixaMacIcon.png')});
        return route.fulfill({contentType:'text/html',body:document});
      }
      if(url.hostname==='image.tmdb.org')return route.fulfill({contentType:'image/svg+xml',
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="hsl('+
          ((Number((url.pathname.match(/(\d+)\.svg$/)||[])[1])||0)*49+160)%360+',25%,26%)"/><circle cx="100" cy="120" r="65" fill="#879392"/></svg>'});
      if(url.hostname!=='api.themoviedb.org')return route.abort();
      urls.push(url);
      if(url.pathname.includes('/search/')){
        const query=url.searchParams.get('query');
        if(query==='Disconnected')return route.abort('internetdisconnected');
        if(query==='Invalid credential')return route.fulfill({status:401,json:{}});
        if(query==='ZZ random')return route.fulfill({json:{results:[],total_pages:1}});
        if(query==='Inter')await new Promise(resolve=>setTimeout(resolve,500));
        const person=query==='Tom Cruise', tv=['The Good Doctor','Breaking Bad','Friends'].includes(query);
        return route.fulfill({json:{total_pages:1,results:[{id:12,media_type:person?'person':tv?'tv':'movie',
          title:query,name:query,original_language:query==='3 Idiots'?'hi':query==='Parasite'?'ko':'en',poster_path:'/9.svg'}]}});
      }
      if(url.pathname.includes('/genre/'))return route.fulfill({json:{genres:[{id:35,name:'Comedy'},{id:18,name:'Drama'}]}});
      if(url.pathname.includes('/collection/'))return route.fulfill({json:{parts:[
        {id:201,title:'Franchise premiere',release_date:'2001-01-01',poster_path:'/4.svg',backdrop_path:'/14.svg'}
      ]}});
      if(url.pathname.includes('watch/providers'))return route.fulfill({json:{results:[{provider_id:8,provider_name:'Netflix',logo_path:'/8.svg'},{provider_id:9,provider_name:'Amazon Prime Video',logo_path:'/9.svg'}]}});
      if(url.pathname.endsWith('/find/tt0000124'))return route.fulfill({json:{tv_results:[{id:124,original_language:'en'}]}});
      if(url.pathname.endsWith('/tv/124'))return route.fulfill({json:{id:124,name:'Watched fixture series',
        original_language:'en',external_ids:{imdb_id:'tt0000124'},seasons:[{season_number:1}]}});
      if(url.pathname.endsWith('/tv/124/season/1'))return route.fulfill({json:{episodes:[1,2,3,4,5].map(episode=>({
        episode_number:episode,air_date:'2020-01-01',name:'Episode '+episode}))}});
      if(url.pathname.includes('/find/'))return route.fulfill({json:{movie_results:[{id:12,original_language:'hi'}],tv_results:[]}});
      if(url.pathname.endsWith('/movie/12'))return route.fulfill({json:{id:12,original_language:'hi',
        release_dates:{results:[{iso_3166_1:'US',release_dates:[{release_date:future}]}]}}});
      if(url.searchParams.get('append_to_response')==='release_dates')return route.fulfill({json:{
        release_dates:{results:[{iso_3166_1:'US',release_dates:[{release_date:recent,type:3}]}]}}});
      if(/\/tv\/\d+$/.test(url.pathname))return route.fulfill({json:{
        last_episode_to_air:{air_date:recent},next_episode_to_air:{air_date:future,season_number:1,episode_number:2}}});
      if(url.pathname.endsWith('/movie/201'))return route.fulfill({json:{id:201,runtime:115}});
      if(url.pathname.endsWith('/movie/310'))return route.fulfill({json:{id:310,runtime:88}});
      return route.fulfill({json:{total_pages:2,results:[
        {id:201,title:'Eligible English title',original_language:'en',poster_path:'/a.svg',release_date:url.searchParams.has('release_date.gte')?future:'2020-01-01',first_air_date:'2020-01-01'},
        {id:202,title:'Excluded Hindi title',original_language:'hi',poster_path:'/b.svg',release_date:url.searchParams.has('release_date.gte')?future:'2020-01-01',first_air_date:'2020-01-01'},
        ...Array.from({length:9},(_,index)=>({id:310+index,title:'English fixture '+(index+1),name:'English fixture '+(index+1),
          original_language:'en',genre_ids:[35,18],backdrop_path:'/10'+index+'.svg',poster_path:'/'+index+'.svg',release_date:url.searchParams.has('release_date.gte')?future:'2020-01-01',first_air_date:'2020-01-01'}))
      ]}});
    });
    await page.addInitScript(()=>{
      localStorage.setItem('liteTmdbKey','11111111111111111111111111111111');
      const library=[{_id:'tt0000123',type:'movie',name:'Personal Hindi film',piOriginalLanguage:'hi',piLiked:true,
        poster:'https://image.tmdb.org/t/p/w342/a.svg',piWatched:true,state:{video_id:'tt0000123',timeOffset:140000,duration:240000,lastWatched:'2025-07-03'}},
        {_id:'tt0000124',type:'series',name:'Watched fixture series',
          piEpisodes:{'tt0000124:1:2':false},state:{video_id:'tt0000124:1:4',timeOffset:36000,duration:140000,lastWatched:'2025-07-04',timesWatched:1}},
        ...Array.from({length:25},(_,index)=>({_id:'tt'+(30000+index),type:'movie',name:'Older watched title '+index,
          removed:true,temp:true,piWatched:true,state:{lastWatched:'2012-03-03'}}))];
      window.fixtureLibrary=library;
      window.fixtureReconcileCalls=0;
      const settings={libraryGet:library,addonsGet:[],tmdbGet:{key:'11111111111111111111111111111111'}};
      Object.defineProperty(window,'webkit',{value:{messageHandlers:{
        piData:{postMessage({id,action,value}){setTimeout(()=>{
          if(action==='libraryReconcile'){
            const index=library.findIndex(row=>row._id===value.expected._id);
            if(index<0||JSON.stringify(library[index])!==JSON.stringify(value.expected))return window.__piReply(id,null,'Changed after preview');
            library[index]=value.row;window.fixtureReconcileCalls++;return window.__piReply(id,true,'');
          }
          window.__piReply(id,action==='posterThumbnail'?value:settings[action]||{},'');
        },0);}},
        stremioMedia:{postMessage(){}},stremioAPI:{postMessage(){}}
      }}});
    });
    await page.goto('https://fixture.test/');
    const capture=async name=>{if(process.env.PI_CAPTURE_DIR)await page.screenshot({path:process.env.PI_CAPTURE_DIR+'/pixa71-'+name+'.png',fullPage:name==='home'});};
    await page.locator('#homeCatalogs .piMediaCard').first().waitFor();
    await page.locator('#homeCatalogs').getByRole('button',{name:'Netflix',exact:true}).waitFor();
    const homeHeadings=await page.locator('#homeCatalogs h2').allTextContents();
    assert.deepEqual(homeHeadings.slice(0,4),['Picks of the Day','Your Next Watch · Movies','Your Next Watch · TV Shows','Streaming Services']);
    const picks=page.locator('#homeCatalogs [data-shelf="Picks of the Day"] .piMediaCard');
    await picks.first().waitFor();
    assert.equal(await picks.count(),10);
    await page.locator('#featuredHome').waitFor({state:'hidden'});
    assert.equal(await page.locator('#featuredHome').textContent(),'');
    async function portrait(card){
      const bounds=await card.locator('.piArtFrame').boundingBox();
      assert.ok(Math.abs(bounds.width*1.5-bounds.height)<2,JSON.stringify(bounds));
      assert.equal(await card.getAttribute('title'),null);
    }
    const firstPick=picks.first();
    await portrait(firstPick);
    await firstPick.hover();
    await page.waitForTimeout(550);
    assert.equal(await page.locator('.pixaQuickActions,.pixaDiscoveryLabel').count(),0);
    assert.deepEqual(homeHeadings.slice(-2),['Watched Movies','Watched TV Shows']);
    assert.ok(homeHeadings.length>6);
    const cover=await page.locator('#continueList .resumeCover').first().boundingBox();
    assert.ok(cover.width>=334&&cover.width<=338);
    await page.evaluate(()=>window.scrollTo(0,0));
    await capture('home-top');
    const nextWatch=page.locator('#homeCatalogs [data-shelf="Your Next Watch · Movies"]');
    await nextWatch.evaluate(shelf=>shelf.scrollIntoView({block:'center'}));
    const nextPoster=nextWatch.locator('.piMediaCard').first();
    await nextPoster.waitFor();
    await portrait(nextPoster);
    await capture('home-personalised');
    async function category(root,shelf,label){
      const button=page.locator(root+' [data-shelf="'+shelf+'"]').getByRole('button',{name:label,exact:true});
      await button.scrollIntoViewIfNeeded();
      await page.waitForFunction(({root,shelf,label})=>Array.from(document.querySelectorAll(
        root+' [data-shelf="'+shelf+'"] button')).some(node=>node.textContent===label&&node.querySelector('img')?.complete),{root,shelf,label});
      const style=await button.evaluate(node=>{
        const labelStyle=getComputedStyle(node),art=getComputedStyle(node.querySelector('img'));
        return [labelStyle.textAlign,labelStyle.alignItems,labelStyle.aspectRatio,art.opacity];
      });
      assert.deepEqual(style,['center','center','2.5 / 1','0.23']);
      return button;
    }
    await category('#homeCatalogs','Browse Movie Genres','Comedy');
    await category('#homeCatalogs','Browse TV Show Genres','Comedy');
    await capture('home-genres');
    await category('#homeCatalogs','Browse by Decade','1990–1999');
    await capture('home-decades');
    const watchedRail=page.locator('[data-shelf="Watched Movies"] .shelfRow');
    await page.evaluate(()=>document.querySelector('[data-shelf="Watched Movies"] .shelfRow').scrollIntoView());
    await watchedRail.locator('button').first().waitFor();
    assert.equal(await watchedRail.locator('button').count(),18);
    await watchedRail.evaluate(rail=>{rail.scrollLeft=rail.scrollWidth;rail.dispatchEvent(new Event('scroll'));});
    assert.equal(await watchedRail.locator('button').count(),26);
    await page.evaluate(()=>window.scrollTo(0,0));
    const netflix=page.locator('#homeCatalogs').getByRole('button',{name:'Netflix',exact:true});
    await netflix.scrollIntoViewIfNeeded();
    await capture('provider-tiles');
    await netflix.click();
    await page.locator('#pixaMacDestination h1').getByText('Netflix',{exact:true}).waitFor();
    await page.locator('#pixaMacDestination .piMediaCard').first().waitFor();
    await capture('provider');
    assert.equal(await page.locator('#pixaMacDestination').getByRole('button',{name:/Explore/}).count(),0);
    await page.getByRole('button',{name:'‹ Back',exact:true}).click();
    await page.locator('#homeCatalogs').getByRole('button',{name:'Amazon Prime Video',exact:true}).click();
    await page.locator('#pixaMacDestination h1').getByText('Amazon Prime Video',{exact:true}).waitFor();
    await page.locator('#pixaMacDestination .piMediaCard').first().waitFor();
    await capture('prime-video');
    await page.getByRole('button',{name:'‹ Back',exact:true}).click();
    await page.locator('#discoverNav').evaluate(button=>button.click());
    await page.locator('#discoverMovies .discoverCard').first().waitFor();
    const nextUpcoming=page.waitForRequest(request=>{
      const url=new URL(request.url());
      return url.searchParams.has('release_date.gte')&&url.searchParams.get('page')==='2';
    });
    await page.locator('#discoverMovieRows').evaluate(rail=>{rail.scrollLeft=rail.scrollWidth;rail.dispatchEvent(new Event('scroll'));});
    await nextUpcoming;
    await page.waitForFunction(()=>document.querySelector('#discoverMovies .discoverMore').hidden);
    await capture('highlights');
    assert.ok(urls.some(url=>url.searchParams.has('release_date.gte')&&url.searchParams.get('page')==='2'));
    await page.locator('#discoverCatalogButton').click();
    await page.locator('#discoverCatalog .homeShelf h2').filter({hasText:'Streaming Services'}).first().waitFor();
    await capture('categories');
    await page.locator('#discover').getByRole('button',{name:'Movies',exact:true}).first().click();
    await page.getByRole('heading',{name:'Movies Picked for You'}).waitFor();
    const movie=page.locator('#pixaPersonalMedia .piMediaCard').first();
    await movie.waitFor();
    await portrait(movie);
    await capture('personalised-movies');
    await page.locator('#discover').getByRole('button',{name:'TV Shows',exact:true}).first().click();
    await page.getByRole('heading',{name:'Shows Picked for You'}).waitFor();
    const show=page.locator('#pixaPersonalMedia .piMediaCard').first();
    await show.waitFor();
    await portrait(show);
    await capture('personalised-tv');
    await page.locator('#discoverCatalogButton').click();
    for(const [shelf,label,query,file] of [
      ['Browse Movie Genres','Comedy','with_genres','genre-catalogue'],
      ['Browse by Decade','1990–1999','primary_release_date.gte','decade-catalogue']
    ]){
      const card=await category('#discoverCatalog',shelf,label);
      const expected=label==='Comedy'?'35':'1990-01-01';
      assert.ok(urls.some(url=>url.searchParams.get(query)===expected));
      await card.click();
      await page.locator('#pixaMacDestination h1').getByText(label,{exact:true}).waitFor();
      const poster=page.locator('#pixaMacDestination .piMediaCard').first();
      await poster.waitFor();
      await portrait(poster);
      await capture(file);
      await page.getByRole('button',{name:'‹ Back',exact:true}).click();
    }
    await page.getByRole('button',{name:'Harry Potter',exact:true}).click();
    await page.getByRole('heading',{name:'Movies in release order'}).waitFor();
    await portrait(page.locator('#pixaMacDestination .piMediaCard').first());
    await capture('franchise');
    await page.getByRole('button',{name:'‹ Back',exact:true}).click();
    await page.getByRole('button',{name:'Filter Movies',exact:true}).click();
    await page.getByLabel('From year').fill('2001');
    await page.getByLabel('Minimum rating').fill('7');
    await page.getByRole('button',{name:'Apply filters'}).click();
    await page.waitForFunction(()=>document.querySelector('#pixaMacDestination .piMediaCard'));
    assert.ok(urls.some(url=>url.searchParams.get('primary_release_date.gte')==='2001-01-01'&&url.searchParams.get('vote_average.gte')==='7'));
    await capture('smart-filters');
    await page.getByRole('button',{name:'‹ Back',exact:true}).click();
    const runtime=page.locator('#discoverCatalog .homeShelf[data-shelf="Movies Under 90 Minutes"]');
    await runtime.scrollIntoViewIfNeeded();
    await runtime.getByRole('button',{name:'English fixture 1',exact:true}).waitFor();
    assert.equal(await runtime.getByRole('button',{name:'Eligible English title',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Streaming Services',exact:true}).count(),0);
    assert.equal(await page.locator('#discoverCatalog #results').isVisible(),false);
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
    await page.locator('#settingsNav').evaluate(button=>button.click());
    await page.getByRole('button',{name:/Reconcile Episode History/}).click();
    await page.getByLabel('Series to reconcile').selectOption('tt0000124');
    await page.getByRole('button',{name:'Preview Earlier Episodes'}).click();
    await page.getByLabel('Infer Season 1 Episode 1').waitFor();
    assert.equal(await page.getByLabel('Infer Season 1 Episode 2').count(),0);
    assert.equal(await page.getByLabel('Infer Season 1 Episode 4').count(),0);
    await capture('reconciliation-preview');
    await page.getByRole('button',{name:'Apply and Journal Changes'}).click();
    await page.getByText(/Applied 2 inferred episode/).waitFor();
    const applied=await page.evaluate(()=>window.fixtureLibrary.find(row=>row._id==='tt0000124'));
    assert.equal(applied.state.timeOffset,36000);
    assert.equal(applied.state.lastWatched,'2025-07-04');
    assert.equal(applied.piEpisodes['tt0000124:1:2'],false);
    assert.ok(applied.state.watched&&applied.piInferredEpisodes['tt0000124:1:1']);
    await page.getByRole('button',{name:'Preview Earlier Episodes'}).click();
    await page.getByText('No eligible earlier episodes were found.').waitFor();
    assert.equal(await page.evaluate(()=>window.fixtureReconcileCalls),1);

    await page.locator('#homeSearchToggle').evaluate(button=>button.click());
    const input=page.locator('#homeSearch'), searchStatus=page.locator('#homeSearchStatus');
    for(const query of ['The Good Doctor','Breaking Bad','Interstellar','Friends','Tom Cruise','3 Idiots','Parasite','Inter']){
      await input.fill(query);
      await page.locator('#homeSearchResults').getByRole('button',{name:query,exact:true}).waitFor();
    }
    await input.fill('Interstellar');
    await page.locator('#homeSearchResults').getByRole('button',{name:'Interstellar',exact:true}).waitFor();
    await capture('search-results');
    await input.fill('ZZ random');
    await page.waitForFunction(()=>document.getElementById('homeSearchStatus').textContent==='No matches');
    await capture('search-no-results');
    for(const [query,message] of [['Disconnected','Search could not connect'],['Invalid credential','TMDB authentication failed']]){
      await input.fill(query);
      await searchStatus.getByText(message,{exact:false}).waitFor();
      await page.getByRole('button',{name:'Retry search'}).waitFor();
    }
    await capture('search-error');
    await page.evaluate(()=>{window.XMLHttpRequest.prototype.send=function(){throw new Error('fixture send failure');};});
    await input.fill('cannot start');
    await searchStatus.getByText('Search could not start.',{exact:false}).waitFor();
    assert.deepEqual(errors,[]);
    console.log(process.env.PLATFORM+': native discovery shell, provider region and language filter, unrestricted personal library and release calendar passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
