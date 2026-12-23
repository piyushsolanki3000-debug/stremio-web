const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium,webkit,firefox}=require('playwright-core');
const engines={chromium,webkit,firefox};
const [root,out]=process.argv.slice(2);
const engine=process.env.PW_ENGINE||'chromium';
const fixtureMedia=fs.readFileSync(path.join(root,'fixture.mp4'));
const portrait='<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#2b4654"/><circle cx="100" cy="95" r="58" fill="#91aba8"/><path d="M0 277L105 116L200 262V300H0Z" fill="#425768"/></svg>';

(async()=>{
  const browser=await engines[engine].launch(engine==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:undefined);
  try{
    const page=await browser.newPage({viewport:{width:1200,height:800},serviceWorkers:'block'});
    const base='https://pixa.test/preview/';
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('var saved=piProfile;',
      'window.fixture={play:()=>{show("player");liteEnter({id:"tt111",name:"Playback fixture",type:"movie"},"");el("url").value="https://pixa.test/preview/fixture.mp4";el("play").click();}, cloud:piSync, recommend:piDiscoverRecommendations};var saved=piProfile;');
    const rows=[
      {_id:'tt0000022',type:'movie',name:'Fixture movie',poster:'https://image.tmdb.org/t/p/w342/fixture.svg',
        piLiked:true,piPreference:'liked',state:{video_id:'tt0000022',timeOffset:91000,duration:4200000}},
      {_id:'tt0000011',type:'series',name:'Fixture series',poster:'https://image.tmdb.org/t/p/w342/other.svg',
        state:{video_id:'tt0000011:1:1',timeOffset:185000,duration:2400000}}
    ];
    let remotePushes=0;
    const remote={_id:'tt0000033',type:'movie',name:'Cloud fixture',state:{video_id:'tt0000033',timeOffset:32000}};
    await page.route('**/*',route=>{
      const request=route.request(),u=new URL(request.url()),p=u.pathname;
      if(u.hostname==='pixa.test'){
        const name=p.slice('/preview/'.length);
        if(!name||name==='index.html')return route.fulfill({contentType:'text/html',body:html});
        if(name==='fixture.mp4'){
          const match=/bytes=(\d+)-(\d*)/.exec(request.headers().range||'');
          if(!match)return route.fulfill({contentType:'video/mp4',body:fixtureMedia,headers:{'Accept-Ranges':'bytes'}});
          const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),fixtureMedia.length-1):fixtureMedia.length-1;
          return route.fulfill({status:206,contentType:'video/mp4',body:fixtureMedia.subarray(start,end+1),
            headers:{'Content-Range':`bytes ${start}-${end}/${fixtureMedia.length}`,'Accept-Ranges':'bytes'}});
        }
        const local=path.join(root,path.basename(name));
        if(fs.existsSync(local))return route.fulfill({path:local});
        return route.abort();
      }
      if(u.hostname==='fixture.supabase.co'){
        if(p==='/rest/v1/pi_records')return route.fulfill({json:[{record_id:remote._id,revision:1,payload:remote}]});
        if(p==='/rest/v1/rpc/pi_push'){
          const posts=request.postDataJSON().p_rows;
          assert.ok(posts.every(row=>row.record_id!==remote._id));
          remotePushes+=posts.length;
          return route.fulfill({json:posts.map((row,i)=>({...row,revision:2+i}))});
        }
      }
      if(u.hostname==='addon.example'&&p.includes('/stream/'))return route.fulfill({json:{streams:[{name:'1080p MP4',url:base+'fixture.mp4'}]}});
      if(u.hostname==='image.tmdb.org')return route.fulfill({contentType:'image/svg+xml',body:portrait});
      if(u.hostname!=='api.themoviedb.org')return route.abort();
      if(p.endsWith('/find/tt0000011'))return route.fulfill({json:{tv_results:[{id:9}]}});
      if(p.endsWith('/find/tt0000022'))return route.fulfill({json:{movie_results:[{id:8}]}});
      if(p.endsWith('/movie/8'))return route.fulfill({json:{id:8,title:'Fixture movie',overview:'Desktop and mobile overview. '.repeat(20),vote_average:7.4,vote_count:1300,genres:[],poster_path:'/fixture.svg',backdrop_path:'/fixture.svg'}});
      if(p.endsWith('/tv/9'))return route.fulfill({json:{id:9,name:'Fixture series',overview:'Series fixture',vote_average:7.3,vote_count:1300,genres:[],seasons:[{season_number:1}],poster_path:'/fixture.svg'}});
      if(p.includes('/tv/9/season/'))return route.fulfill({json:{episodes:[{episode_number:1,name:'Episode 1',air_date:'2023-01-01'}]}});
      if(p.endsWith('/credits'))return route.fulfill({json:{cast:[]}});
      const people=p.includes('/person'),tv=p.includes('/tv'),batch=Number(u.searchParams.get('page'))||1;
      return route.fulfill({json:{total_pages:p.includes('/search/')?2:1,results:Array.from({length:6},(_,i)=>({
        id:batch*100+i,media_type:people?'person':tv?'tv':'movie',name:people?'Person '+i:'Fixture series '+i,
        title:people?undefined:'Fixture movie '+i,poster_path:people?undefined:'/fixture.svg',profile_path:people?'/fixture.svg':undefined,
        original_language:'en',release_date:u.searchParams.has('release_date.gte')?new Date(Date.now()+864e5).toISOString().slice(0,10):'2024-01-01',
        vote_count:1300,vote_average:7.4
      }))}});
    });
    await page.goto(base,{waitUntil:'load'});
    assert.match(await page.title(),/Pixa/);
    assert.equal(await page.locator('#brandHome img').count(),1);
    const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest')));
    assert.equal(manifest.scope,'./');assert.equal(manifest.icons.length,3);
    const encrypted=await page.evaluate(async rows=>{
      await pixaStore('libraryPut',rows);
      await pixaStore('tmdbPut',{key:'00000000000000000000000000000000'});
      await pixaStore('syncPut',{origin:'https://fixture.supabase.co',owner:'owner',key:'sb_publishable_fixture',refresh:'fixture-refresh'});
      await pixaStore('addonsPut',[{url:'https://addon.example/manifest.json',name:'Fixture',manifest:{id:'fixture',resources:['stream']}}]);
      return pixaTransfer('transferEncrypt',{password:'fixture only passphrase',payload:{version:1,
        cloud:{origin:'https://other.supabase.co',owner:'other',key:'sb_publishable_other'},
        addons:[{url:'https://added.example/manifest.json?token=fixture',manifest:{id:'added',resources:[]}}]}});
    },rows);
    const cryptoResult=await page.evaluate(async encrypted=>{
      const unpack=await pixaTransfer('transferDecrypt',{password:'fixture only passphrase',payload:encrypted});
      const wrong=await pixaTransfer('transferDecrypt',{password:'wrong password for test',payload:encrypted}).then(()=>false,()=>true);
      return [unpack.addons.length,wrong];
    },encrypted);
    assert.deepEqual(cryptoResult,[1,true]);
    await page.reload({waitUntil:'load'});
    async function click(id){await page.locator('#'+id).evaluate(button=>button.click());}
    async function capture(name){
      if(!out)return;
      fs.mkdirSync(out,{recursive:true});
      await page.screenshot({path:path.join(out,engine+'-'+name+'.png')});
    }
    await page.locator('#continueList .resumeCover').first().waitFor();
    await page.locator('#homePanel .piArtFrame').first().waitFor();
    await capture('home-desktop');
    await click('libNav');
    const resume=page.locator('.piMacContinue .piMediaCard');
    await resume.first().waitFor();
    assert.equal(await resume.count(),2);
    await capture('library');
    await resume.first().click();
    await page.locator('#detail .heroResume').waitFor();
    assert.match(await page.locator('#detail .heroResume').textContent(),/Resume/);
    assert.equal(await page.locator('#player').isVisible(),false);
    await capture('media-title');
    await page.getByRole('button',{name:'Close title details'}).click();
    await click('discoverNav');
    await page.locator('#discoverMovieRows .discoverArt').first().waitFor();
    await capture('discover-highlights');
    await click('discoverCatalogButton');
    await capture('discover-category');
    await click('homeSearchToggle');
    await page.locator('#liteSearchSegments').getByRole('button',{name:'People',exact:true}).click();
    await page.locator('#homeSearch').fill('fixture');
    await page.getByRole('button',{name:'Load more results'}).click();
    await page.waitForFunction(()=>document.querySelectorAll('#homeSearchResults .piSearchPerson').length===12);
    await click('settingsNav');
    await capture('settings');
    await page.getByRole('button',{name:'Device Configuration Transfer'}).click();
    await page.getByLabel('Transfer password').fill('fixture only passphrase');
    await page.getByRole('heading',{name:'Device Configuration Transfer'}).locator('..').locator('input[type=file]').setInputFiles({
      name:'pixa-transfer.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(encrypted))
    });
    await page.getByRole('button',{name:'Apply and Keep Existing Cloud'}).click();
    await page.getByText('Service configuration saved and verified.',{exact:false}).waitFor();
    const storage=await page.evaluate(async()=>Promise.all([pixaStore('syncGet'),pixaStore('addonsGet'),pixaStore('libraryGet')]));
    assert.equal(storage[0].refresh,'fixture-refresh');
    assert.equal(storage[1].length,2);
    assert.equal(storage[2].length,2);
    await page.evaluate(async()=>{
      const config=await pixaStore('syncGet');
      await window.fixture.cloud(config,{access_token:'fixture-token'});
    });
    assert.ok(remotePushes>=2);
    assert.equal(await page.evaluate(async()=>(await pixaStore('libraryGet')).length),3);
    await click('homeNav');
    for(const [name,width,height] of [['iphone',393,852],['tablet',768,1024],['android',360,800]]){
      await page.setViewportSize({width,height});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      if(width<=600){
        assert.equal(await page.locator('#liteMainNav').evaluate(nav=>getComputedStyle(nav).position),'fixed');
        assert.ok((await page.locator('#liteMainNav').boundingBox()).y>height-100);
        assert.equal(await page.locator('#liteMainNav button:visible').count(),5);
      }
      await capture(name);
    }
    await page.setViewportSize({width:1200,height:800});
    if(await page.evaluate(()=>!!document.querySelector('video').canPlayType('video/mp4; codecs="avc1.42E01E"'))){
      await page.evaluate(()=>window.fixture.play());
      await page.waitForFunction(()=>document.querySelector('video').currentTime>0.15);
      await capture('h264-player');
      console.log(engine+': synthetic H.264 MP4 playback advanced');
    }else console.log(engine+': H.264 decoder unavailable in this test runner');
    assert.deepEqual(errors,[]);
    console.log(engine+': responsive PI shell, IndexedDB, encrypted import, session preservation, cloud fixture and manifest passed');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
