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
    const errors=[],urls=[],legacyRequests=[];
    page.on('pageerror',error=>errors.push(error.message));
    const document=fs.readFileSync(process.argv[2],'utf8').replace('var saved=piProfile;',
      'var originalFixtureCard=piCard;piCard=function(rail,title,mode){var card=originalFixtureCard(rail,title,mode);card.dataset.fixtureKind=piKind(title);return card;};window.pixaFixture={show:show,content:function(){settingsPage(settingsCards.indexOf(pixaContent));}};var saved=piProfile;');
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
      if(url.hostname==='image.tmdb.org')return route.fulfill({contentType:'image/svg+xml',
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="hsl('+
          ((Number((url.pathname.match(/(\d+)\.svg$/)||[])[1])||0)*49+160)%360+',25%,26%)"/><circle cx="100" cy="120" r="65" fill="#879392"/></svg>'});
      if(url.hostname!=='api.themoviedb.org')return route.abort();
      urls.push(url);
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
      if(url.pathname.includes('/genre/'))return route.fulfill({json:{genres:[{id:35,name:'Comedy'},{id:18,name:'Drama'}]}});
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
          if(action==='libraryReconcile'){
            const index=library.findIndex(row=>row._id===value.expected._id);
            if(index<0||JSON.stringify(library[index])!==JSON.stringify(value.expected))return window.__piReply(id,null,'Changed after preview');
            library[index]=value.row;window.fixtureReconcileCalls++;return window.__piReply(id,true,'');
          }
          window.__piReply(id,action==='posterThumbnail'?value:settings[action]||{},'');
        },0);}},
        stremioMedia:{postMessage(){}},stremioAPI:{postMessage(){throw new Error('Legacy account bridge called');}}
      }}});
    });
    await page.goto('https://fixture.test/');
    const capture=async name=>{if(process.env.PI_CAPTURE_DIR)await page.screenshot({path:process.env.PI_CAPTURE_DIR+'/pixa71-'+name+'.png',fullPage:name==='home'});};
    await page.locator('#homeCatalogs .piMediaCard').first().waitFor();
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
    await firstPick.hover();
    await page.waitForTimeout(550);
    assert.equal(await page.locator('.pixaQuickActions,.pixaDiscoveryLabel').count(),0);
    assert.equal(homeHeadings.at(-1),'Watch History');
    assert.equal(await page.locator('#homeCatalogs button[aria-label^="Explore"]').count(),0);
    assert.ok(homeHeadings.length>6);
    await page.locator('#continueList .resumeCover').first().waitFor();
    const cover=await page.locator('#continueList .resumeCover').first().boundingBox();
    assert.ok(cover.width>=334&&cover.width<=338);
    await page.evaluate(()=>window.scrollTo(0,0));
    await capture('home-all');
    await capture('continue-watching');
    assert.equal(await page.locator('#discoverNav').isVisible(),false);
    assert.equal(await page.getByRole('button',{name:'Search from Discover'}).count(),0);
    const modes=page.getByRole('group',{name:'Home content'});
    const choose=label=>modes.getByRole('button',{name:label,exact:true}).click();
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
      await page.getByRole('button',{name:kind==='movie'?'Filter Movies':'Filter TV Shows',exact:true}).click();
      await page.getByLabel('Genre',{exact:true}).selectOption('35');
      await page.getByLabel('From year').fill('1990');
      await page.getByLabel('Minimum rating').fill('8');
      await page.getByRole('button',{name:'Apply filters'}).click();
      await page.locator('.pixaSmartGrid .piMediaCard').first().waitFor();
      assert.ok(urls.some(url=>url.pathname.endsWith('/discover/'+kind)&&url.searchParams.get('with_genres')==='35'&&
        url.searchParams.get(kind==='movie'?'primary_release_date.gte':'first_air_date.gte')==='1990-01-01'));
      const grid=page.locator('.pixaSmartGrid');
      await page.waitForFunction(()=>document.querySelectorAll('.pixaSmartGrid .piMediaCard').length===30);
      const filterPage=url=>url.searchParams.get('vote_average.gte')==='8'&&url.searchParams.get('with_genres')==='35'&&
        url.pathname.endsWith('/discover/'+kind);
      assert.ok(!urls.filter(filterPage).some(url=>Number(url.searchParams.get('page'))>2));
      await capture('filters-'+kind);
      await grid.locator('.piMediaCard').last().scrollIntoViewIfNeeded();
      await page.waitForFunction(()=>document.querySelectorAll('.pixaSmartGrid .piMediaCard').length===60);
      await page.getByRole('button',{name:'Reset',exact:true}).click();
      assert.equal(await page.getByLabel('From year').inputValue(),'');
      await page.locator('.pixaSmartGrid .piMediaCard').first().waitFor();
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
    await page.locator('.pixaHomeFeeds').scrollIntoViewIfNeeded();
    await page.locator('#discoverMovies').waitFor();
    await page.locator('#discoverMovies').scrollIntoViewIfNeeded();
    await upcoming.waitFor();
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
    const input=page.locator('#homeSearch'), searchStatus=page.locator('#homeSearchResults .homeShelf').first();
    await page.getByRole('heading',{name:'People',exact:true}).waitFor();
    await page.locator('#pixaGlobalTags').getByRole('button',{name:'faith',exact:true}).waitFor();
    await input.fill('gospel movies');
    await page.locator('#pixaGlobalTags').getByRole('button',{name:'gospel',exact:true}).waitFor();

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
    await page.evaluate(()=>{window.XMLHttpRequest.prototype.send=function(){setTimeout(()=>this.ontimeout(),10);};});
    await input.fill('timed out');
    await searchStatus.getByText('Search timed out.',{exact:false}).waitFor();
    await page.evaluate(()=>{window.XMLHttpRequest.prototype.send=function(){throw new Error('fixture send failure');};});
    await input.fill('cannot start');
    await searchStatus.getByText('Search could not start.',{exact:false}).waitFor();
    assert.deepEqual(legacyRequests,[]);
    assert.deepEqual(errors,[]);
    console.log(process.env.PLATFORM+': native discovery shell, provider region and language filter, unrestricted personal library and release calendar passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
