const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,webkit}=require('playwright-core');

(async()=>{
  const browser=process.env.PW_ENGINE==='webkit'?await webkit.launch():
    await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:393,height:852},hasTouch:true});
    const errors=[];
    const html=fs.readFileSync(process.argv[2],'utf8').replace('var saved=piProfile;',
      'window.fixtureRecommend=piDiscoverRecommendations;window.fixtureBrowse=browseTmdbRows;window.fixtureDetail=detail;window.fixtureState=()=>({addons:addons.map(x=>x.url),quality:pref("piPhoneQuality","1080p")});var saved=piProfile;');
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.hostname==='pi.test')return route.fulfill({contentType:'text/html',body:html});
      if(url.hostname==='torrentio.example'&&url.pathname.includes('/stream/'))return route.fulfill({json:{
        streams:[{name:'Fixture 1080p MP4',url:'https://media.example/fixture.mp4'}]
      }});
      if(url.hostname==='image.tmdb.org'){
        const svg='<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240"><rect width="160" height="240" fill="#374452"/><circle cx="80" cy="96" r="51" fill="#738d91"/><path d="M0 230L95 107L160 200V240H0Z" fill="#354c4f"/></svg>';
        return route.fulfill({contentType:'image/svg+xml',body:svg});
      }
      if(url.hostname==='api.themoviedb.org'){
        const path=url.pathname;
        if(path.endsWith('/find/tt0000011'))return route.fulfill({json:{tv_results:[{id:9}]}});
        if(path.endsWith('/find/tt0000022'))return route.fulfill({json:{movie_results:[{id:8}]}});
        const title='Fixture title with a long name for mobile wrapping';
        if(path.endsWith('/collection/20'))return route.fulfill({json:{name:'Avengers Collection',
          parts:Array.from({length:5},(_,i)=>({id:120+i,title:'Fixture Avengers title',poster_path:'/fixture.svg'}))
        }});
        if(path.endsWith('/movie/8'))return route.fulfill({json:{id:8,title,belongs_to_collection:{id:20},overview:'A synthetic movie detail fixture. '.repeat(40),tagline:'A full width tagline',vote_count:1200,vote_average:7.4,genres:[],poster_path:'/fixture.svg',backdrop_path:'/backdrop.svg'}});
        if(path.endsWith('/tv/9'))return route.fulfill({json:{id:9,name:title,overview:'A synthetic series detail fixture.',vote_count:1200,vote_average:7.4,genres:[],seasons:[{season_number:1}],poster_path:'/fixture.svg',backdrop_path:'/backdrop.svg'}});
        if(path.includes('/tv/9/season/'))return route.fulfill({json:{episodes:Array.from({length:24},(_,i)=>({episode_number:i+1,name:'Fixture episode '+(i+1),air_date:'2023-01-01',still_path:'/fixture.svg'}))}});
        if(path.endsWith('/credits'))return route.fulfill({json:{cast:Array.from({length:7},(_,i)=>({id:i+1,name:'Cast '+(i+1),character:'Character '+(i+1),profile_path:'/fixture.svg'}))}});
        const people=path.includes('/person/');
        return route.fulfill({json:{total_pages:1,results:Array.from({length:5},(_,index)=>({
          id:index+100,name:(people?'Person ':'Fixture ')+(index+1),title:people?undefined:'Fixture '+(index+1),
          media_type:people?'person':path.includes('/tv')?'tv':'movie',poster_path:people?undefined:'/fixture.svg',
          profile_path:people&&index<4?'/fixture.svg':null,original_language:'en',
          release_date:url.searchParams.has('release_date.gte')?new Date(Date.now()+864e5).toISOString().slice(0,10):'2024-01-01',
          vote_average:7,vote_count:1400
        }))}});
      }
      return route.abort();
    });
    await page.addInitScript(()=>{
      window.fixtureMedia=[];
      window.fixtureStore=JSON.parse(sessionStorage.getItem("fixture-store")||"{}");
      Object.defineProperty(window,'webkit',{value:{messageHandlers:{
        stremioMedia:{postMessage(message){window.fixtureMedia.push(message);}},
        piData:{postMessage({id,action,value}){
          setTimeout(()=>{
            let result=null;
            if(action.endsWith('Put')){window.fixtureStore[action.slice(0,-3)]=value;result=true;}
            if(action.endsWith('Get'))result=window.fixtureStore[action.slice(0,-3)]||(action==='addonsGet'||action==='libraryGet'?[]:{});
            if(action==='osSearch')result={data:[]};
            if(action==='transferDecrypt')result=window.fixturePayload;
            if(action==='transferApply'){
              result={};
              for(const [key,change] of Object.entries(value)){
                window.fixtureStore[key]=change.next;result[key]=change.next;
              }
              sessionStorage.setItem('fixture-store',JSON.stringify(window.fixtureStore));
            }
            window.__piReply(id,result,'');
          },0);
        }}
      }}});
    });
    await page.goto('https://pi.test/',{waitUntil:'load'});
    await page.locator('.piPhoneSetup').getByRole('button',{name:'Import Existing Device Configuration'}).click();
    await page.getByRole('heading',{name:'Device Configuration Transfer'}).waitFor();
    const payload={
      version:1,cloud:{origin:'https://example.supabase.co',key:'sb_publishable_fixture',owner:'fixture-owner'},
      addons:[
        {url:'https://torrentio.example/config/manifest.json?provider=torbox&key=synthetic',manifest:{id:'torrentio',resources:['stream']}},
        {url:'https://comet.example/manifest.json?key=synthetic',manifest:{id:'comet',resources:[]}}
      ],
      subtitles:{key:'fixture-key'},tmdb:'11111111111111111111111111111111',
      preferences:{piLanguages:'en',piPhoneQuality:'720p'},subtitleLanguages:'en',autoSubtitles:'off'
    };
    const transferFile=page.getByRole('heading',{name:'Device Configuration Transfer'}).locator('..').locator('input[type=file]');
    async function preview(data){
      await page.evaluate(value=>{window.fixturePayload=value;},data);
      await page.getByLabel('Transfer password').fill('fixture only password');
      await transferFile.setInputFiles({name:'configuration.json',mimeType:'application/json',
        buffer:Buffer.from(JSON.stringify({format:'stremio-lite-pi-transfer',data:Buffer.concat([Buffer.from([1]),Buffer.alloc(80)]).toString('base64')}))});
      await page.getByRole('heading',{name:'Review configuration'}).waitFor();
    }
    async function apply(label='Apply Configuration'){
      await page.getByRole('button',{name:label,exact:true}).click();
      await page.getByText('Service configuration saved and verified.',{exact:false}).waitFor();
    }
    assert.match(await page.locator('#liteHeaderInfo').textContent(),/Version 0.6.0 · Project Independence · iPhone Build 5/);
    await preview(payload);
    assert.deepEqual(await page.evaluate(()=>window.fixtureStore),{});
    await apply();
    const fresh=await page.evaluate(()=>window.fixtureStore);
    assert.equal(fresh.sync.owner,'fixture-owner');
    assert.equal(fresh.sync.refresh,undefined);
    assert.equal(fresh.addons.length,2);
    assert.equal(fresh.subtitle.key,'fixture-key');
    assert.equal(fresh.tmdb.key.length,32);
    const live={origin:'https://other.supabase.co',key:'sb_publishable_existing',owner:'existing',refresh:'fixture-refresh'};
    await page.evaluate(value=>{
      Object.assign(window.fixtureStore,{sync:value,library:[{_id:'tt123'}],pending:{tt123:'pending'}});
    },live);
    const conflict=JSON.parse(JSON.stringify(payload));
    conflict.addons[0].url='https://torrentio.example/other/manifest.json?provider=torbox';
    await preview(conflict);
    await apply('Apply and Keep Existing Cloud');
    assert.deepEqual((await page.evaluate(()=>window.fixtureStore)).addons,fresh.addons);
    await preview(conflict);
    await page.getByLabel('Replace conflicting add-ons and service keys').check();
    await apply('Apply and Keep Existing Cloud');
    await preview(conflict);
    await apply('Apply and Keep Existing Cloud');
    const merged=await page.evaluate(()=>window.fixtureStore);
    assert.equal(merged.addons.length,2);
    assert.equal(merged.addons[0].url,conflict.addons[0].url);
    assert.deepEqual(merged.sync,live);
    assert.deepEqual(merged.library,[{_id:'tt123'}]);
    assert.deepEqual(merged.pending,{tt123:'pending'});
    assert.deepEqual(await page.evaluate(()=>window.fixtureState()),{addons:merged.addons.map(x=>x.url),quality:'1080p'});
    await page.reload({waitUntil:'load'});
    await page.waitForFunction(()=>window.fixtureState().addons.length===2);
    assert.deepEqual((await page.evaluate(()=>window.fixtureStore)).addons,merged.addons);
    async function capture(name,reset=true){
      if(!process.env.PI_CAPTURE_DIR)return;
      fs.mkdirSync(process.env.PI_CAPTURE_DIR,{recursive:true});
      if(reset)await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:process.env.PI_CAPTURE_DIR+'/iphone-'+name+'.png'});
    }
    async function tap(id){await page.locator('#'+id).evaluate(button=>button.click());}
    async function cardWidth(selector){
      const cards=page.locator(selector);
      await cards.first().waitFor();
      const frames=await cards.evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().toJSON()));
      assert.ok(frames.every(frame=>Math.abs(frame.width-frames[0].width)<1));
      return frames[0].width;
    }
    await tap('homeNav');
    const posterWidth=await cardWidth('#homePanel .shelfRow>.piMediaCard:visible');
    assert.equal(posterWidth,108);
    const poster=await page.locator('#homePanel .shelfRow>.piMediaCard .piArtFrame').first().boundingBox();
    assert.equal(poster.height,162);
    for(const heading of ['Recommended for You Movies','Recommended for You TV Shows']){
      const shelf=page.locator('#homePanel .homeShelf').filter({has:page.getByRole('heading',{name:heading,exact:true})});
      const frame=shelf.locator('.piArtFrame').first();
      await frame.waitFor();
      const size=await frame.evaluate(frame=>[frame.offsetWidth,frame.offsetHeight]);
      assert.deepEqual(size,[posterWidth,poster.height]);
    }
    await capture('home');
    await tap('discoverNav');
    await tap('discoverHighlightsButton');
    await page.evaluate(()=>window.fixtureRecommend());
    const upcoming=page.locator('#discoverMovieRows .discoverArt').first();
    await upcoming.waitFor();
    const measures={};
    const reference=await upcoming.boundingBox();
    for(const [key,id] of [['recommendedMovies','discoverRecommendedMovies'],['recommendedTV','discoverRecommendedTV']]){
      const rail=page.locator('#'+id+' .discoverRail');
      const card=rail.locator('.piArtFrame').first();
      await card.waitFor();
      const bounds=await card.boundingBox();
      assert.deepEqual([bounds.x,bounds.width,bounds.height],[reference.x,reference.width,reference.height]);
      const gap=await rail.evaluate(node=>getComputedStyle(node).gap);
      assert.equal(gap,await page.locator('#discoverMovieRows').evaluate(node=>getComputedStyle(node).gap));
      assert.equal(await card.evaluate(el=>getComputedStyle(el).borderRadius),await upcoming.evaluate(el=>getComputedStyle(el).borderRadius));
      measures[key]=[bounds.width,bounds.height,gap];
    }
    measures.upcoming=[reference.width,reference.height];
    await upcoming.scrollIntoViewIfNeeded();
    await capture('upcoming-and-recommendations',false);
    await page.locator('#discoverRecommendedTV').scrollIntoViewIfNeeded();
    await capture('recommended-tv',false);
    await page.mouse.move(190,420);
    await page.mouse.wheel(0,400);
    await page.waitForFunction(()=>window.scrollY>50);
    const header=await page.locator('body > header').boundingBox();
    assert.equal(header.width,393);
    assert.equal(header.x,0);
    assert.equal(header.y,0);
    assert.equal(await page.locator('body > header').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(0, 0, 0)');
    await capture('full-width-header-scrolled',false);
    await tap('discoverCatalogButton');
    await page.evaluate(()=>window.fixtureBrowse('movie/popular','movie',document.getElementById('serviceResults')));
    assert.ok(Math.abs(await cardWidth('#serviceResults .tile:visible')-posterWidth)<2);
    await capture('discover-category');
    await page.evaluate(()=>{
      const store=window.fixtureStore;
      store.library=Array.from({length:5},(_,index)=>({
        _id:index===1?'tt0000011':'tt00000'+(22+index),name:'Library title '+(index+1),type:index===1?'series':'movie',
        poster:'https://image.tmdb.org/t/p/w342/fixture.svg',piLiked:true,piPreference:'liked',
        state:index<2?{video_id:index===1?'tt0000011:1:3':'tt00000'+(22+index),timeOffset:120000,duration:4200000}:{}
      }));
      for(const row of store.library.slice(0,2)){
        localStorage.setItem('liteCwArt:'+row._id,JSON.stringify({day:'fixture',url:'https://image.tmdb.org/t/p/w1280/backdrop.svg'}));
      }
      sessionStorage.setItem('fixture-store',JSON.stringify(store));
    });
    await page.reload({waitUntil:'load'});
    const resume=page.locator('#continueList .resumeCover').first();
    await resume.waitFor();
    assert.equal((await resume.boundingBox()).width,270);
    assert.equal((await resume.boundingBox()).height,152);
    assert.equal((await resume.locator('.resumePlay').boundingBox()).width,48);
    assert.equal((await resume.locator('.resumeTrack').boundingBox()).height,3);
    await capture('home-continue-watching');
    await tap('libNav');
    const libraryContinue=page.locator('.piPhoneLibraryContinue');
    assert.equal(await cardWidth('.piPhoneLibraryContinue .piArtFrame:visible'),posterWidth);
    assert.equal((await libraryContinue.locator('.piArtFrame').first().boundingBox()).height,162);
    assert.equal(await libraryContinue.locator('.resumeInfo,.resumeTrack,.resumePlay,small').count(),0);
    assert.ok(Math.abs(await cardWidth('#libraryresults .tile:visible')-posterWidth)<2);
    assert.equal((await libraryContinue.locator('.piArtFrame').first().boundingBox()).x,
      (await page.locator('#libraryresults .tile:visible').first().boundingBox()).x);
    assert.equal(await libraryContinue.locator('button').count(),2);
    await capture('library-continue-and-added');
    const playerMessages=()=>page.evaluate(()=>window.fixtureMedia.filter(message=>message.action==='play'||message.action==='preparePlayback').length);
    const beforeLibrary=await playerMessages();
    for(const [index,name] of [[0,'movie'],[1,'series']]){
      await libraryContinue.locator('button').nth(index).click();
      const play=page.locator('#detail .heroResume');
      await play.waitFor();
      assert.match(await play.textContent(),name==='movie'?/Resume/:/Resume S1 E3/);
      assert.equal(await playerMessages(),beforeLibrary);
      assert.equal(await page.locator('#player').isVisible(),false);
      await capture('library-continue-'+name+'-detail');
      await page.getByRole('button',{name:'Close title details'}).click();
    }
    await tap('homeNav');
    await page.locator('#continueList .resumeCover img').first().click({force:true});
    await page.waitForFunction(()=>window.fixtureMedia.some(message=>message.action==='play'));
    assert.equal(await page.locator('#player').isVisible(),true);
    await page.reload({waitUntil:'load'});
    await tap('libNav');
    await page.getByRole('button',{name:'Liked',exact:true}).click();
    assert.ok(Math.abs(await cardWidth('.piPosterGrid .piMediaCard:visible')-posterWidth)<2);
    const likedType=await page.getByLabel('Liked media type').boundingBox();
    const likedSort=await page.getByLabel('Sort likes').boundingBox();
    assert.ok(likedSort.x-likedType.x-likedType.width>=8);
    await capture('liked');
    for(const [kind,id] of [['movie','tt0000022'],['series','tt0000011']]){
      await page.evaluate(([kind,id])=>window.fixtureDetail({id,type:kind,name:'Fixture title'}),[kind,id]);
      await page.locator('#detail .heroActions .piPreference').waitFor();
      const bounds=await page.locator('#detail .frontMetadata').boundingBox();
      assert.ok(bounds.width>=350);
      assert.equal(await page.evaluate(()=>document.body.classList.contains('desktopDetail')),false);
      await page.waitForFunction(()=>document.querySelector('#detail .desktopRatings').textContent.includes('TMDB'));
      assert.equal((await page.locator('#detail .desktopRatings').textContent()).match(/TMDB/g).length,1);
      await capture(kind+'-title');
      if(kind==='movie'){
        await page.getByText('About this title',{exact:true}).click();
        const description=await page.locator('#detail .desktopSynopsis p').boundingBox();
        assert.ok(description.width>=330);
        await capture('movie-about-expanded');
        await page.mouse.move(185,470);
        await page.mouse.wheel(0,2000);
        await page.waitForFunction(()=>window.scrollY>400);
        await page.locator('#detail .relatedSection').last().scrollIntoViewIfNeeded();
        await page.locator('.piDetailCollection .relatedList').waitFor();
        const spacing=await page.evaluate(()=>{
          const collection=document.querySelector('.piDetailCollection');
          const related=document.querySelector('.relatedSection:not(.piDetailCollection)');
          const rail=related.querySelector('.relatedList');
          const end=collection.querySelector('.relatedList').getBoundingClientRect().bottom;
          const bottom=document.documentElement.scrollHeight-(end+window.scrollY);
          return {gap:collection.getBoundingClientRect().top-rail.getBoundingClientRect().bottom,
            railHeight:rail.getBoundingClientRect().height,bottom,
            background:getComputedStyle(collection).backgroundColor,
            collectionHeight:collection.querySelector('img').getBoundingClientRect().height};
        });
        assert.ok(spacing.gap>=12&&spacing.gap<=20,JSON.stringify(spacing));
        assert.equal(spacing.railHeight,162);
        assert.equal(spacing.collectionHeight,162);
        assert.equal(spacing.background,'rgba(0, 0, 0, 0)');
        assert.ok(spacing.bottom>=60&&spacing.bottom<=72,JSON.stringify(spacing));
        measures.withCollection=spacing;
        await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
        await capture('more-like-this-and-avengers',false);
      }else{
        const episodes=page.locator('#detail .episodeList');
        await episodes.waitFor();
        const extent=await episodes.evaluate(el=>el.scrollWidth-el.clientWidth);
        assert.ok(extent>100);
        await episodes.evaluate(el=>{el.scrollLeft=160;});
        await page.waitForFunction(()=>document.querySelector('#detail .episodeList').scrollLeft>0);
        const actions=page.locator('#detail .heroActions');
        await actions.locator('.heroResume span').evaluate(el=>{el.textContent='Resume S6 E23';});
        for(const button of await actions.locator('button:visible').all()){
          const area=await button.boundingBox();
          assert.ok(area.x>=0&&area.x+area.width<=393);
        }
        await capture('series-title-episodes');
        await page.locator('.relatedList').first().waitFor();
        const bottom=await page.locator('.relatedList').last().evaluate(rail=>
          document.documentElement.scrollHeight-window.scrollY-rail.getBoundingClientRect().bottom);
        assert.ok(bottom>=60&&bottom<=72,bottom);
        measures.withoutCollection={bottom};
        await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
        await capture('more-like-this-final-section',false);
      }
    }
    await tap('homeSearchToggle');
    await page.locator('#liteSearchSegments').getByRole('button',{name:'All',exact:true}).click();
    await page.locator('#homeSearchResults .piArtFrame').first().waitFor();
    await capture('search');
    await page.locator('#liteSearchSegments').getByRole('button',{name:'People'}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.piSearchPerson').length===5);
    const widths=await page.locator('.piSearchPerson .piArtFrame').evaluateAll(frames=>
      frames.map(frame=>frame.getBoundingClientRect().toJSON()));
    assert.equal(widths[0].width,108);
    assert.ok(Math.abs(widths[3].x-widths[0].x)<1);
    assert.ok(widths[3].y>widths[0].bottom);
    const nav=page.locator('nav').filter({has:page.locator('#homeNav')});
    assert.equal(await nav.locator('button:visible').count(),5);
    const tabBar=await nav.boundingBox();
    assert.ok(tabBar.y>780&&tabBar.y+tabBar.height<=852);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
    assert.deepEqual(errors,[]);
    await capture('people');
    await page.setViewportSize({width:320,height:568});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    const compactHeader=await page.locator('body > header').boundingBox();
    assert.equal(compactHeader.x,0);
    assert.equal(compactHeader.width,320);
    const compact=await cardWidth('.piSearchPerson .piArtFrame:visible');
    assert.equal(compact,108);
    await capture('people-compact');
    if(process.env.PI_CAPTURE_DIR)fs.writeFileSync(process.env.PI_CAPTURE_DIR+'/iphone-layout-measurements.json',JSON.stringify(measures,null,2));
    console.log('Phone onboarding, configuration handoff without session tokens, five-tab navigation and People grid passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
