const {chromium}=require('playwright-core'), fs=require('node:fs'), assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1024,height:768}});
  page.setDefaultTimeout(6000);
  const html=fs.readFileSync(process.argv[2]||'/tmp/stremio-native/index.html','utf8').replace('function ipadCompatibility(st) {',`
window.setupSaver=function(){
 auth='fixture';
 addons=[{name:'Fixture',url:'https://media.test/manifest.json',manifest:{resources:['stream'],types:['movie','series']}}];
 var series={id:'tt1234567',name:'Example',type:'series'};
 series.videos=[1,2].map(function(ep){return {id:series.id+':1:'+ep,season:1,episode:ep,title:'Part '+ep}});
 getMeta=function(m,done){done(null,{meta:series})};
 api=function(path,payload,done){done(null,[])};
 request=function(url,done){
   if(url.indexOf('/stream/')>=0){window.providerRequests++;done(null,{streams:fixtureSources});return}
   done(new Error('Unneeded metadata'));
 };
 el('autoSync').checked=false;
 return {
   settings:function(value){el('nativeBatterySaver').checked=value;el('nativeBatterySaver').onchange()},
   enabled:function(){return nativeSaverEnabled},
   open:function(){detail(Object.assign({quickResume:true,resumeVideo:series.videos[0].id},series))},
   manual:function(){el('liteSources').click();nativeUIKitMirrorMenu('sources')},
   current:function(){return {id:playingRecord.video,time:playingRecord.native.time,phase:playingRecord.native.phase}}
 };
};
function ipadCompatibility(st) {`);
  const mkv={name:'1080p H.264 MKV',url:'https://media.test/a.mkv',cached:true};
  const hd={name:'1080p H.264 AAC MP4',url:'https://media.test/a.mp4'};
  const lower={name:'720p H.264 MP4',url:'https://media.test/lower.mp4'};
  await page.route('**/*',r=>r.request().url()==='https://fixture.saver/'?r.fulfill({body:html,contentType:'text/html'}):r.abort());
  await page.addInitScript(values=>{
    window.mediaMessages=[];window.providerRequests=0;window.fixtureSources=values;window.liteNativeUIKit=true;
    Object.defineProperty(window,'webkit',{value:{messageHandlers:{stremioMedia:{postMessage(m){mediaMessages.push(m)}}}}});
  },[mkv,hd,lower]);
  await page.goto('https://fixture.saver/',{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>window.test=setupSaver());
  assert.equal(await page.evaluate(()=>test.enabled()),false);
  await page.evaluate(()=>{test.settings(true);test.open()});
  await page.waitForFunction(()=>mediaMessages.some(m=>m.action==='play'));
  const lastPlay=()=>page.evaluate(()=>mediaMessages.filter(m=>m.action==='play').at(-1));
  const first=await lastPlay();
  assert.equal(first.url,hd.url);
  assert(first.batterySaver && first.saverEligible);
  await page.evaluate(token=>liteNativePlayback(token,'failed',0,0,0),first.token);
  await page.waitForFunction(token=>mediaMessages.some(m=>m.action==='play'&&Number(m.token)>Number(token)),first.token);
  const fallback=await lastPlay();
  assert.equal(fallback.url,lower.url);
  assert(fallback.batterySaver && fallback.saverRejected);
  await page.evaluate(()=>test.open());
  await page.waitForFunction(token=>mediaMessages.some(m=>m.action==='play'&&Number(m.token)>Number(token)),fallback.token);
  const selected=await lastPlay();
  assert.equal(selected.url,hd.url);
  await page.evaluate(token=>{
    liteNativePlayback(token,'ready',42,300,0);
    liteNativeInterfaceAction(token,'batterySaver',null,43,0);
  },selected.token);
  assert.equal(await page.locator('#nativeBatterySaver').evaluate(el=>el.checked),false);
  assert.equal((await lastPlay()).token,selected.token);
  assert.deepEqual(await page.evaluate(()=>test.current()),{id:'tt1234567:1:1',time:43,phase:'ready'});
  const requests=await page.evaluate(()=>providerRequests);
  await page.evaluate(token=>{
    test.manual();
    liteNativeInterfaceAction(token,'batterySaver',null,48.5,0);
  },selected.token);
  assert.equal(await page.evaluate(()=>providerRequests),requests);
  const menu=()=>page.evaluate(()=>mediaMessages.filter(m=>m.menu).at(-1).menu);
  let rows=(await menu()).rows;
  assert(!rows.some(row=>row.title.includes('MKV')));
  assert(rows.some(row=>row.title.includes('1080p')));
  const mp4Row=rows.find(row=>row.title.includes('720p')&&row.id);
  await page.evaluate(([token,id])=>liteNativeInterfaceAction(token,'select',id,52.75,0),[selected.token,mp4Row.id]);
  const replacement=await lastPlay();
  assert.equal(replacement.offset,52.75);
  await page.evaluate(token=>{
    liteNativePlayback(token,'ready',52.75,300,0);
    liteNativeInterfaceAction(token,'next',null,55,0);
  },replacement.token);
  await page.waitForFunction(old=>mediaMessages.some(m=>m.action==='play'&&Number(m.token)>Number(old)),replacement.token);
  assert.equal((await lastPlay()).url,hd.url);
  await page.locator('#nativeMkvEngine').evaluate(element=>{element.value='vlc';element.onchange()});
  await page.reload({waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('#nativeMkvEngine').inputValue(),'vlc');
  await page.evaluate(()=>{window.test=setupSaver();fixtureSources=fixtureSources.slice(0,1);test.open()});
  assert.equal(await page.evaluate(()=>test.enabled()),true);
  await page.waitForFunction(()=>mediaMessages.some(m=>m.menu&&m.menu.rows.some(row=>row.title==='No battery-efficient MP4 sources available.')));
  rows=(await menu()).rows;
  assert(rows.some(row=>row.title==='Search again'));
  const off=rows.find(row=>row.title==='Turn off Battery Saver');
  assert(off);
  const pendingToken=await page.evaluate(()=>mediaMessages.filter(m=>m.action==='preparePlayback').at(-1).token);
  await page.evaluate(([token,id])=>liteNativeInterfaceAction(token,'select',id),[pendingToken,off.id]);
  rows=(await menu()).rows;
  assert(rows.some(row=>row.title.includes('MKV')));
  assert.equal(await page.evaluate(()=>test.enabled()),false);
  assert(await page.locator('#nativeMkvEngine option[value="experimental"]').evaluate(option=>option.disabled));
  console.log('Saver persistence, native and Settings toggle sync, cached filtering, MP4-only fallback, exact source switch, next episode, empty-state recovery and disabled experimental route passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
