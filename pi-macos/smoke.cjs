const assert=require('node:assert/strict');
const fs=require('node:fs');
const {webkit,chromium}=require('playwright-core');

(async()=>{
  const browser=process.env.PW_ENGINE==='webkit'?await webkit.launch():
    await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:1100,height:700}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const html=fs.readFileSync(process.argv[2],'utf8').replace('var saved=piProfile;',
      'window.piMacTest={openDetail:detail,search:runHomeSearch};var saved=piProfile;');
    const portrait='<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#243e48"/><circle cx="100" cy="95" r="58" fill="#8ea799"/><path d="M0 277L105 116L200 262V300H0Z" fill="#445f60"/></svg>';
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),path=url.pathname;
      if(url.hostname==='pi.test')return route.fulfill({contentType:'text/html',body:html});
      if(url.hostname==='image.tmdb.org')return route.fulfill({contentType:'image/svg+xml',body:portrait});
      if(url.hostname==='addon.example'&&path.includes('/stream/'))
        return route.fulfill({json:{streams:[{name:'1080p MP4 fixture',url:'https://media.example/fixture.mp4'}]}});
      if(url.hostname!=='api.themoviedb.org')return route.abort();
      if(path.endsWith('/find/tt0000011'))return route.fulfill({json:{tv_results:[{id:9}]}});
      if(path.endsWith('/find/tt0000022'))return route.fulfill({json:{movie_results:[{id:8}]}});
      if(path.endsWith('/movie/8'))return route.fulfill({json:{id:8,title:'Fixture movie',overview:'A desktop summary. '.repeat(25),
        vote_average:7.4,vote_count:1200,genres:[],poster_path:'/fixture.svg',backdrop_path:'/backdrop.svg'}});
      if(path.endsWith('/tv/9'))return route.fulfill({json:{id:9,name:'Fixture series',overview:'A desktop series fixture.',
        vote_average:7.2,vote_count:1200,genres:[],seasons:[{season_number:1}],poster_path:'/fixture.svg'}});
      if(path.includes('/tv/9/season/'))return route.fulfill({json:{episodes:[{episode_number:1,name:'Episode 1',air_date:'2023-01-01'}]}});
      if(path.endsWith('/credits'))return route.fulfill({json:{cast:[{id:1,name:'Fixture performer',profile_path:'/fixture.svg'}]}});
      const people=path.includes('/person'),tv=path.includes('/tv');
      const batch=Number(url.searchParams.get('page'))||1;
      return route.fulfill({json:{total_pages:path.includes('/search/')?2:1,results:Array.from({length:6},(_,i)=>({
        id:100*batch+i,media_type:people?'person':tv?'tv':'movie',name:people?(path.includes('/search/')?'Search Person ':'Person ')+i:'Fixture series '+i,
        title:people?undefined:'Fixture movie '+i,poster_path:people?undefined:'/fixture.svg',
        profile_path:people?'/fixture.svg':undefined,original_language:'en',
        release_date:url.searchParams.has('release_date.gte')?new Date(Date.now()+864e5).toISOString().slice(0,10):'2024-01-01',
        vote_count:1200,vote_average:7.4
      }))}});
    });
    await page.addInitScript(()=>{
      const library=[
        {_id:'tt0000022',type:'movie',name:'Fixture movie',poster:'https://image.tmdb.org/t/p/w342/fixture.svg',
          piLiked:true,piPreference:'liked',state:{video_id:'tt0000022',timeOffset:91000,duration:4200000}},
        {_id:'tt0000011',type:'series',name:'Fixture series',poster:'https://image.tmdb.org/t/p/w342/fixture.svg',
          state:{video_id:'tt0000011:1:1',timeOffset:185000,duration:2400000}}
      ];
      const sync={origin:'https://fixture.supabase.co',key:'sb_publishable_existing',owner:'fixture-owner',refresh:'fixture-session'};
      window.fixtureStore={library,sync,tmdb:{key:'11111111111111111111111111111111'},
        addons:[{url:'https://addon.example/manifest.json',name:'Fixture',manifest:{id:'fixture',resources:['stream']}}]};
      window.fixtureMedia=[];
      for(const row of library)localStorage.setItem('liteCwArt:'+row._id,
        JSON.stringify({day:'fixture',url:'https://image.tmdb.org/t/p/w1280/backdrop.svg'}));
      Object.defineProperty(window,'webkit',{value:{messageHandlers:{
        stremioMedia:{postMessage(value){window.fixtureMedia.push(value);}},
        piData:{postMessage({id,action,value}){
          setTimeout(()=>{
            let result={};
            if(action.endsWith('Get'))result=window.fixtureStore[action.slice(0,-3)]||{};
            if(action==='osSearch')result={data:[]};
            if(action==='posterThumbnail')result=value;
            if(action==='libraryPut'){
              for(const row of value)window.fixtureStore.library=window.fixtureStore.library.map(old=>old._id===row._id?row:old);
              result=true;
            }
            if(action==='transferDecrypt')result=window.fixturePayload;
            if(action==='transferApply'){
              for(const [key,change] of Object.entries(value)){
                window.fixtureStore[key]=change.next;result[key]=change.next;
              }
            }
            window.__piReply(id,result,'');
          },0);
        }}
      }}});
    });
    await page.goto('https://pi.test/',{waitUntil:'load'});
    async function click(id){await page.locator('#'+id).evaluate(button=>button.click());}
    async function capture(name){
      if(!process.env.PI_CAPTURE_DIR)return;
      fs.mkdirSync(process.env.PI_CAPTURE_DIR,{recursive:true});
      await page.screenshot({path:process.env.PI_CAPTURE_DIR+'/'+name+'.png'});
    }
    await page.locator('#continueList .resumeCover').first().waitFor();
    const home=page.locator('#homePanel [data-shelf="Picks of the Day"] .piMediaCard .piArtFrame').first();
    await home.waitFor();
    const homeSize=await home.boundingBox();
    assert.ok(Math.abs(homeSize.width*1.5-homeSize.height)<2);
    await capture('home-1100');
    await click('libNav');
    const resume=page.locator('.piMacContinue .piMediaCard');
    await resume.first().waitFor();
    assert.equal(await resume.count(),2);
    const resumeArt=await resume.first().locator('.piArtFrame').boundingBox();
    const savedArt=await page.locator('#libPanel [data-shelf="Added to Library"] .piArtFrame').first().boundingBox();
    assert.ok(Math.abs(resumeArt.width*1.5-resumeArt.height)<2);
    assert.equal(resumeArt.width,savedArt.width);
    await capture('library-1100');
    await resume.first().click();
    await page.locator('#detail .heroResume').waitFor();
    assert.match(await page.locator('#detail .heroResume').textContent(),/Resume/);
    assert.equal(await page.evaluate(()=>window.fixtureMedia.some(event=>event.action==='play')),false);
    await page.waitForFunction(()=>document.querySelector('#detail .desktopRatings').textContent.includes('TMDB'));
    assert.equal((await page.locator('#detail .desktopRatings').textContent()).match(/TMDB/g).length,1);
    assert.equal(await page.locator('#detail .pixaRecommendationControls').count(),0);
    const preference=page.locator('#detail .piPreference');
    for(const next of ['disliked','neutral','liked']){
      await preference.click();
      await page.waitForFunction(state=>document.querySelector('#detail .piPreference')?.dataset.preference===state,next);
    }
    await capture('title-1100');
    await page.getByRole('button',{name:'Close title details'}).click();
    await click('homeNav');
    await page.locator('#discoverHighlights').scrollIntoViewIfNeeded();
    await page.locator('#discoverMovies .discoverCard').first().waitFor();
    await capture('discover-1100');
    await click('homeSearchToggle');
    await page.locator('#homeSearch').fill('fixture');
    const people=page.locator('#homeSearchResults .pixaSearchRail[aria-label="People results"]');
    await people.getByRole('button',{name:'Search Person 0',exact:true}).first().waitFor();
    await people.evaluate(rail=>{rail.scrollLeft=rail.scrollWidth;rail.dispatchEvent(new Event('scroll'));});
    await page.waitForFunction(()=>document.querySelectorAll('#homeSearchResults .piSearchPerson').length===12);
    await page.setViewportSize({width:680,height:500});
    const person=await page.locator('.piSearchPerson .piArtFrame').first().boundingBox();
    assert.ok(Math.abs(person.width*1.5-person.height)<2);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),680);
    await capture('search-people-680');

    await click('settingsNav');
    await page.getByRole('button',{name:'Device Configuration Transfer'}).click();
    const payload={version:1,cloud:{origin:'https://other.supabase.co',key:'sb_publishable_other',owner:'other'},
      addons:[{url:'https://other.example/manifest.json?token=fixture',manifest:{id:'other',resources:[]}}]};
    await page.evaluate(value=>{window.fixturePayload=value;},payload);
    await page.getByLabel('Transfer password').fill('fixture only password');
    await page.getByRole('heading',{name:'Device Configuration Transfer'}).locator('..').locator('input[type=file]').setInputFiles({
      name:'configuration.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({
        format:'stremio-lite-pi-transfer',data:Buffer.concat([Buffer.from([1]),Buffer.alloc(80)]).toString('base64')
      }))
    });
    await page.getByRole('button',{name:'Apply and Keep Existing Cloud'}).click();
    await page.getByText('Service configuration saved and verified.',{exact:false}).waitFor();
    const stored=await page.evaluate(()=>window.fixtureStore);
    assert.equal(stored.sync.refresh,'fixture-session');
    assert.equal(stored.addons.length,2);
    assert.equal(stored.library.length,2);
    assert.deepEqual(errors,[]);
    console.log('Desktop Home and Library, title navigation, poster sizing, paged People Search, and configuration merge passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
