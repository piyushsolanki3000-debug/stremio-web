const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--no-sandbox']
  });
  try {
    const page = await browser.newPage();
    const html = fs.readFileSync(process.argv[2], 'utf8').replace('function ipadCompatibility(st) {', `
window.seedContinue = function () {
  auth = 'fixture';
  el('smartAuto').checked = false;
  el('autoSync').checked = false;
  el('nativeMkv').checked = true;
  addons = [{name:'Fixture',url:'https://media.test/manifest.json',manifest:{resources:['stream'],types:['movie','series']}}];
  var video = 'tt1234567:3:5';
  libraryItems = [
    {_id:'tt1234567',type:'series',name:'Saved episode',state:{video_id:video,timeOffset:42000,duration:120000}},
    {_id:'tt2345678',type:'movie',name:'Saved movie',state:{video_id:'old-movie-alias',timeOffset:37000,duration:120000}}
  ];
  getMeta = function (m, done) {
    done(null,{meta:{id:m.id,name:m.name,type:m.type,videos:m.type==='series'?
      [{id:video,season:3,episode:5,title:'The right episode',thumbnail:'https://media.test/episode.jpg'},
       {id:'tt1234567:3:6',season:3,episode:6,title:'Another episode'},
       {id:'tt1234567:1:1',season:1,episode:1,title:'Pilot'},
       {id:'tt1234567:0:1',season:0,episode:1,title:'Special'}]:undefined}});
  };
  api = function (path, payload, done) { done(null,[]); };
  request = function (url, done) {
    if (url.indexOf('/stream/') < 0) {done(new Error('Unneeded metadata'));return;}
    requested.push(url);
    var mkv = url.indexOf('/series/') >= 0;
    done(null,{streams:[{name:'1080p H.264 '+(mkv?'MKV':'MP4'),url:'https://media.test/movie.'+(mkv?'mkv':'mp4')}]});
  };
  show('homePanel');
  renderContinue();
  window.currentVideo = function () { return playingRecord.video; };
  window.enableAutoNext = function (enabled) { el('autoNext').checked=enabled; };
  window.seedSeasonTransition = function () {
    nextVideos[playingRecord.video]={id:'tt1234567',type:'series',name:'Saved episode',resumeVideo:'tt1234567:1:1',quickResume:true};
  };
  window.checkTrailerRouting = function () {
      const previous = messages.length;
      const cinemeta=liteTitleTrailer({trailers:[{source:'https://youtu.be/YoHD9XEInc0'}]});
      const trailerStream=liteTitleTrailer({trailerStreams:[{ytId:'b9EkMc79ZSU'}]});
      for(const source of [cinemeta,trailerStream,'https://www.youtube.com/watch?v=OMOVFvcNfvE',
        'https://www.youtube.com.evil.test/watch?v=OMOVFvcNfvE','https://youtu.be/short'])
        liteDiscoverTrailer(source,'Trailer fixture');
      return messages.slice(previous).filter(message=>message.action==='phoneTrailer').map(message=>message.video);
  };
  window.clearNext = function () { delete nextVideos[playingRecord.video]; };
  window.episodeMetadata = function (mode) {
    if (mode==='restore') liteEpisodeContext=window.savedEpisodeMetadata;
    else { window.savedEpisodeMetadata=liteEpisodeContext; liteEpisodeContext=null; }
  };
  window.currentOffset = function (id) { return libraryItems.find(item => item.state.video_id===id).state.timeOffset; };
};
function ipadCompatibility(st) {`);
    await page.route('**/*', route => route.request().url() === 'https://mac.test/'
      ? route.fulfill({contentType:'text/html',body:html}) : route.abort());
    await page.addInitScript(() => {
      window.liteNativeUIKit = true;
      window.messages = [];
      window.requested = [];
      Object.defineProperty(window,'webkit',{value:{messageHandlers:{stremioMedia:{
        postMessage(message) { messages.push(message); }
      }}}});
    });
    for (const fixture of [
      {name:'Saved episode', id:'tt1234567:3:5', offset:42, format:'mkv'},
      {name:'Saved movie', id:'tt2345678', offset:37, format:'mp4'}
    ]) {
      await page.goto('https://mac.test/',{waitUntil:'domcontentloaded'});
      await page.evaluate(() => seedContinue());
      await page.getByRole('button',{name:'Continue playing '+fixture.name}).click();
      await page.waitForFunction(() => messages.some(message => message.action==='play'));
      const current = await page.evaluate(() => ({
        play: messages.find(message => message.action==='play'), requested: requested[0],
        video: currentVideo()
      }));
      assert.equal(current.video,fixture.id);
      assert(current.requested.includes(fixture.id) || current.requested.includes(encodeURIComponent(fixture.id)));
      assert.equal(current.play.offset,fixture.offset);
      assert.equal(current.play.format,fixture.format);
      const menu = (action,value) => page.evaluate(({token,action,value}) => {
        const previous = messages.length;
        liteNativeInterfaceAction(token,action,value,42,0);
        return messages.slice(previous).filter(message=>message.menu).at(-1)?.menu;
      },{token:current.play.token,action,value});
      await page.evaluate(token=>liteNativePlayback(token,'ready',42,120,0),current.play.token);
      if(fixture.format==='mkv'){
        const original = await menu('episodes');
        assert.equal(original.page,'episodes:3');
        assert.equal(original.rows.find(row=>row.current).title,'The right episode');
        assert(Array.isArray(original.rows.find(row=>row.current).artwork));
        const picker = await menu('seasons');
        assert.deepEqual(picker.rows.map(row=>row.title),['Season 1','Season 3','Specials']);
        const season = await menu('select',picker.rows[0].id);
        assert.equal(season.page,'episodes:1');
        assert.equal(season.rows[0].title,'Pilot');
        await page.evaluate(()=>episodeMetadata('hide'));
        const loading=await menu('episodes');
        assert.match(loading.rows[0].title,/loading/);
        await page.evaluate(()=>episodeMetadata('restore'));
        assert.equal((await menu('select',loading.rows[1].id)).page,'episodes:3');
      }else assert.equal(await menu('episodes'),undefined);
      await page.evaluate(token => {
        liteNativePlayback(token,'closed',54,120,0);
      },current.play.token);
      const updated = await page.evaluate(id => currentOffset(id),fixture.id);
      assert.equal(updated,54000);
    }
    await page.goto('https://mac.test/',{waitUntil:'domcontentloaded'});
    await page.evaluate(() => seedContinue());
    await page.getByRole('button',{name:'Continue playing Saved episode'}).click();
    await page.waitForFunction(() => messages.some(message => message.action==='play'));
    await page.evaluate(() => {
      const {token} = messages.find(message => message.action==='play');
      liteNativePlayback(token,'ready',42,120,0);
      liteNativeInterfaceAction(token,'episodes',null,54,0);
      const {menu} = messages.filter(message=>message.menu?.page==='episodes:3').at(-1);
      liteNativeInterfaceAction(token,'select',menu.rows.find(row=>row.title==='Another episode').id,54,0);
    });
    await page.waitForFunction(() => requested.some(url => decodeURIComponent(url).includes('tt1234567:3:6')));
    assert.equal(await page.evaluate(() => currentOffset('tt1234567:3:5')),54000);
    console.log('Continue Watching, season order, artwork arrays, missing metadata, movie guard, and episode switching with prior progress passed.');
    for (const mode of ['countdown','cancel','manual','season','final','error','credits']) {
      await page.goto('https://mac.test/',{waitUntil:'domcontentloaded'});
      await page.evaluate(() => seedContinue());
      await page.getByRole('button',{name:'Continue playing Saved episode'}).click();
      await page.waitForFunction(() => messages.some(message => message.action==='play'));
      const result=await page.evaluate(testMode=>{
        const {token}=messages.find(message=>message.action==='play');
        const action=(name,value)=>liteNativeInterfaceAction(token,name,value,115,0);
        enableAutoNext(testMode!=='manual');
        if(testMode==='final')clearNext();
        if(testMode==='season')seedSeasonTransition();
        liteNativePlayback(token,'ready',42,120,0);
        const count=()=>messages.filter(message=>message.menu?.page==='phone-watch-next').length;
        if(testMode==='error')liteNativePlayback(token,'failed',87,120,0);
        else if(testMode==='credits')action('skip-credits');
        else {
          const ended=testMode==='season'||testMode==='final'||testMode==='manual';
          if(ended)liteNativePlayback(token,'ended',120,120,0);
          else action('credits');
          const latest=messages.filter(message=>message.menu?.page==='phone-watch-next').at(-1)?.menu;
          const before=count();
          if(testMode==='cancel'){
            action('select',latest.rows.find(row=>row.title==='Cancel').id);
            action('select',latest.countdownAction);
          }else if(testMode==='countdown'||testMode==='season'){
            action('select',latest.countdownAction);
            action('select',latest.countdownAction);
          }else if(testMode==='manual')action('select',latest.rows.find(row=>row.title==='Play Next').id);
          if(ended)liteNativePlayback(token,'ended',120,120,0);
          return {latest,before,after:count()};
        }
        return {after:count()};
      },mode);
      if(mode==='error')assert.equal(result.after,0);
      if(mode==='final'){
        assert.equal(result.latest.title,'Series complete');
        assert.equal(result.latest.countdown,0);
        assert.equal(result.after,result.before);
      }
      if(mode==='cancel'){
        assert.equal(result.latest.countdown,8);
        assert.equal(await page.evaluate(()=>requested.length),1);
      }
      if(mode==='manual')assert.equal(result.latest.countdown,0);
      if(['countdown','manual','season','credits'].includes(mode)){
        const target = mode==='season'?'tt1234567:1:1':'tt1234567:3:6';
        await page.waitForFunction(id=>requested.some(url=>decodeURIComponent(url).includes(id)),target);
        assert.equal(await page.evaluate(id=>requested.filter(url=>decodeURIComponent(url).includes(id)).length,target),1);
      }
    }
    console.log('Watch Next, countdown dispatch, cancel, Auto Next off, season transition, final episode, errors and duplicate events passed.');
    const trailers = await page.evaluate(() => checkTrailerRouting());
    assert.deepEqual(trailers,['YoHD9XEInc0','b9EkMc79ZSU','OMOVFvcNfvE']);
    console.log('Cinemeta, TMDB video-ID routing and invalid YouTube IDs passed.');


  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
