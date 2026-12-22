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
      'window.fixtureImport=piImportConfiguration;var saved=piProfile;');
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.hostname==='pi.test')return route.fulfill({contentType:'text/html',body:html});
      if(url.hostname==='api.themoviedb.org'){
        return route.fulfill({json:{results:Array.from({length:5},(_,index)=>({
          id:index+1, name:'Person '+(index+1), media_type:'person', profile_path:null
        }))}});
      }
      return route.abort();
    });
    await page.addInitScript(()=>{
      window.fixtureStore={};
      Object.defineProperty(window,'webkit',{value:{messageHandlers:{
        stremioMedia:{postMessage(){}},
        piData:{postMessage({id,action,value}){
          setTimeout(()=>{
            let result=null;
            if(action.endsWith('Put')){window.fixtureStore[action.slice(0,-3)]=value;result=true;}
            if(action.endsWith('Get'))result=window.fixtureStore[action.slice(0,-3)]||(action==='addonsGet'||action==='libraryGet'?[]:{});
            window.__piReply(id,result,'');
          },0);
        }}
      }}});
    });
    await page.goto('https://pi.test/',{waitUntil:'load'});
    await page.locator('.piPhoneSetup').getByRole('button',{name:'Import Existing Device Configuration'}).click();
    await page.getByRole('heading',{name:'Device Configuration Transfer'}).waitFor();
    const result=await page.evaluate(()=>window.fixtureImport({
      version:1,cloud:{origin:'https://example.supabase.co',key:'sb_publishable_fixture',owner:'fixture-owner'},
      addons:[{url:'https://fixture.example/manifest.json',manifest:{id:'fixture',resources:[]}}],
      subtitles:{key:'fixture-key'},tmdb:'11111111111111111111111111111111',
      preferences:{piLanguages:'en'},subtitleLanguages:'en',autoSubtitles:'off'
    }));
    assert.match(result,/sign in/);
    const store=await page.evaluate(()=>window.fixtureStore);
    assert.equal(store.sync.owner,'fixture-owner');
    assert.equal(store.sync.refresh,undefined);
    assert.equal(store.addons.length,1);
    assert.equal(store.subtitle.key,'fixture-key');
    assert.equal(store.tmdb.key.length,32);
    await page.evaluate(()=>document.getElementById('homeSearchToggle').click());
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
    if(process.env.PI_CAPTURE_DIR){
      fs.mkdirSync(process.env.PI_CAPTURE_DIR,{recursive:true});
      await page.screenshot({path:process.env.PI_CAPTURE_DIR+'/iphone-search.png'});
    }
    console.log('Phone onboarding, configuration handoff without session tokens, five-tab navigation and People grid passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
