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
      [{id:video,season:3,episode:5,title:'The right episode'}]:undefined}});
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
      await page.evaluate(token => {
        liteNativePlayback(token,'ready',42,120,0);
        liteNativePlayback(token,'closed',54,120,0);
      },current.play.token);
      const updated = await page.evaluate(id => currentOffset(id),fixture.id);
      assert.equal(updated,54000);
    }
    console.log('Continue Watching cards resolved the saved episode and movie, dispatched the resume offset, and updated progress on close.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
