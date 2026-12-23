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
      'window.fixtureBrowse=browseTmdbRows;window.fixtureDetail=detail;window.fixtureState=()=>({addons:addons.map(x=>x.url),quality:pref("piPhoneQuality","1080p")});var saved=piProfile;');
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.hostname==='pi.test')return route.fulfill({contentType:'text/html',body:html});
      if(url.hostname==='image.tmdb.org'){
        const svg='<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240"><rect width="160" height="240" fill="#374452"/><circle cx="80" cy="96" r="51" fill="#738d91"/><path d="M0 230L95 107L160 200V240H0Z" fill="#354c4f"/></svg>';
        return route.fulfill({contentType:'image/svg+xml',body:svg});
      }
      if(url.hostname==='api.themoviedb.org'){
        const path=url.pathname;
        if(path.endsWith('/find/tt0000011'))return route.fulfill({json:{tv_results:[{id:9}]}});
        if(path.endsWith('/find/tt0000022'))return route.fulfill({json:{movie_results:[{id:8}]}});
        const title='Fixture title with a long name for mobile wrapping';
        if(path.endsWith('/movie/8'))return route.fulfill({json:{id:8,title,overview:'A synthetic movie detail fixture.',genres:[],poster_path:'/fixture.svg',backdrop_path:'/backdrop.svg'}});
        if(path.endsWith('/tv/9'))return route.fulfill({json:{id:9,name:title,overview:'A synthetic series detail fixture.',genres:[],seasons:[{season_number:1}],poster_path:'/fixture.svg',backdrop_path:'/backdrop.svg'}});
        if(path.includes('/tv/9/season/'))return route.fulfill({json:{episodes:[{episode_number:1,name:'Fixture episode',air_date:'2023-01-01'}]}});
        const people=path.includes('/person/');
        return route.fulfill({json:{total_pages:1,results:Array.from({length:5},(_,index)=>({
          id:index+100,name:(people?'Person ':'Fixture ')+(index+1),title:people?undefined:'Fixture '+(index+1),
          media_type:people?'person':path.includes('/tv')?'tv':'movie',poster_path:people?undefined:'/fixture.svg',
          profile_path:people&&index<4?'/fixture.svg':null,release_date:'2024-01-01',vote_average:7,vote_count:1400
        }))}});
      }
      return route.abort();
    });
    await page.addInitScript(()=>{
      window.fixtureStore=JSON.parse(sessionStorage.getItem("fixture-store")||"{}");
      Object.defineProperty(window,'webkit',{value:{messageHandlers:{
        stremioMedia:{postMessage(){}},
        piData:{postMessage({id,action,value}){
          setTimeout(()=>{
            let result=null;
            if(action.endsWith('Put')){window.fixtureStore[action.slice(0,-3)]=value;result=true;}
            if(action.endsWith('Get'))result=window.fixtureStore[action.slice(0,-3)]||(action==='addonsGet'||action==='libraryGet'?[]:{});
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
        {url:'https://torrentio.example/config/manifest.json?provider=torbox&key=synthetic',manifest:{id:'torrentio',resources:[]}},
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
    assert.match(await page.locator('#liteHeaderInfo').textContent(),/Version 0.6.0 · Project Independence · iPhone Build 3/);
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
    async function capture(name){
      if(!process.env.PI_CAPTURE_DIR)return;
      fs.mkdirSync(process.env.PI_CAPTURE_DIR,{recursive:true});
      await page.evaluate(()=>window.scrollTo(0,0));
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
    assert.ok(posterWidth>105&&posterWidth<120,posterWidth);
    await capture('home');
    await tap('discoverNav');
    await tap('discoverHighlightsButton');
    await capture('discover-highlights');
    await tap('discoverCatalogButton');
    await page.evaluate(()=>window.fixtureBrowse('movie/popular','movie',document.getElementById('serviceResults')));
    assert.ok(Math.abs(await cardWidth('#serviceResults .tile:visible')-posterWidth)<2);
    await capture('discover-category');
    await page.evaluate(()=>{
      const store=window.fixtureStore;
      store.library=Array.from({length:5},(_,index)=>({
        _id:'tt00000'+(22+index),name:'Library title '+(index+1),type:'movie',
        poster:'https://image.tmdb.org/t/p/w342/fixture.svg',piLiked:true,piPreference:'liked',state:{}
      }));
      sessionStorage.setItem('fixture-store',JSON.stringify(store));
    });
    await page.reload({waitUntil:'load'});
    await tap('libNav');
    assert.ok(Math.abs(await cardWidth('#libraryresults .tile:visible')-posterWidth)<2);
    await capture('library');
    await page.getByRole('button',{name:'Liked',exact:true}).click();
    assert.ok(Math.abs(await cardWidth('.piPosterGrid .piMediaCard:visible')-posterWidth)<2);
    await capture('liked');
    for(const [kind,id] of [['movie','tt0000022'],['series','tt0000011']]){
      await page.evaluate(([kind,id])=>window.fixtureDetail({id,type:kind,name:'Fixture title'}),[kind,id]);
      await page.locator('#detail .heroActions .piPreference').waitFor();
      await capture(kind+'-title');
    }
    await tap('homeSearchToggle');
    await page.locator('#liteSearchSegments').getByRole('button',{name:'All',exact:true}).click();
    await page.locator('#homeSearchResults .piArtFrame').first().waitFor();
    await capture('search');
    await page.locator('#liteSearchSegments').getByRole('button',{name:'People'}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.piSearchPerson').length===5);
    const widths=await page.locator('.piSearchPerson .piArtFrame').evaluateAll(frames=>
      frames.map(frame=>frame.getBoundingClientRect().toJSON()));
    assert.ok(widths[0].width>90&&widths[0].width<140);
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
    const compact=await cardWidth('.piSearchPerson .piArtFrame:visible');
    assert.ok(compact>85&&compact<100,compact);
    await capture('people-compact');
    console.log('Phone onboarding, configuration handoff without session tokens, five-tab navigation and People grid passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
