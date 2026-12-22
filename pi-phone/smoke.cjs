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
      'window.fixtureState=()=>({addons:addons.map(x=>x.url),quality:pref("piPhoneQuality","1080p")});var saved=piProfile;');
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
    assert.match(await page.locator('#liteHeaderInfo').textContent(),/Version 0.6.0 · Project Independence · iPhone Build 2/);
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
