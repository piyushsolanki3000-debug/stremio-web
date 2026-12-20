const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args:['--no-sandbox']
  });
  try {
    for (const type of ['movie','series']) {
      const context = await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1});
      const page = await context.newPage();
      const item = {_id:'tt1234567',name:'Library Fixture',type,removed:false,temp:false,
        _mtime:'2025-01-01T00:00:00Z',state:{timeOffset:42000,duration:120000,video_id:type==='movie'?'tt1234567':'tt1234567:1:1',timesWatched:1}};
      let remote = structuredClone(item), offline = false, stale = false, writes = 0;
      const html = fs.readFileSync(process.argv[2],'utf8').replace('function ipadCompatibility(st) {', 
        'window.setupLibraryFixture=function(type){auth="fixture";nativeOwner="fixture-user";addons=[];' +
        'getMeta=function(m,done){done(null,{meta:{id:m.id,name:m.name,type:m.type,trailers:[{ytId:"M7lc1UVf-VE"}],videos:[{id:"tt1234567:1:1",season:1,episode:1,title:"Pilot"}]}})};' +
        'api("datastoreGet",{authKey:auth,collection:"libraryItem",all:true},function(err,rows){libraryItems=rows;phoneRenderLibrary(rows);detail({id:"tt1234567",type:type,name:"Library Fixture"})})};\nfunction ipadCompatibility(st) {');
      await page.addInitScript(() => {
        Object.defineProperty(window,'webkit',{value:{messageHandlers:{stremioMedia:{postMessage(){}}}}});
      });
      await page.route('**/*',async route => {
        const url = route.request().url();
        if (url === 'https://phone.test/') return route.fulfill({body:html,contentType:'text/html'});
        if (url === 'https://api.strem.io/api/datastoreGet') {
          return route.fulfill({json:{result:[stale ? item : remote]}});
        }
        if (url === 'https://api.strem.io/api/datastorePut') {
          writes++;
          if (offline) return route.fulfill({status:500,json:{error:{message:'offline'}}});
          remote = route.request().postDataJSON().changes[0];
          return route.fulfill({json:{result:{}}});
        }
        return route.abort();
      });
      async function open() {
        await page.goto('https://phone.test/');
        await page.evaluate(type => setupLibraryFixture(type),type);
        await page.locator('.libraryIcon').waitFor();
      }
      await open();
      let button = page.locator('.libraryIcon');
      assert.equal(await button.getAttribute('aria-pressed'),'true');
      await page.locator('.extraCard').first().waitFor();
      assert.equal(await page.locator('.heroTrailer').count(),0);
      offline = true;
      await button.click();
      await page.getByText('Could not remove from Library. Try again.').waitFor();
      assert.equal(await button.getAttribute('aria-pressed'),'true');
      offline = false;
      await page.evaluate(() => {let b=document.querySelector('.libraryIcon'); b.click(); b.click();});
      await page.waitForFunction(() => !document.querySelector('.libraryIcon').disabled);
      assert.equal(writes,2);
      assert.equal(remote.removed,true);
      assert.deepEqual(remote.state,item.state);
      assert.equal(await button.getAttribute('aria-pressed'),'false');
      assert.equal(await page.locator('#libraryresults .tile').count(),0);
      stale = true;
      await open();
      assert.equal(await button.getAttribute('aria-pressed'),'false');
      assert.equal(await page.locator('#libraryresults .tile').count(),0);
      stale = false;
      await page.reload();
      await page.evaluate(type=>setupLibraryFixture(type),type);
      await page.getByRole('button',{name:'Add to library'}).waitFor();
      await button.click();
      await page.getByRole('button',{name:'Remove from library'}).waitFor();
      assert.equal(remote.removed,false);
      assert.equal(await page.locator('#libraryresults .tile').count(),0,
        'Add refreshes library membership and server record; the existing library listing refreshes on navigation');
      console.log(type+': failure rollback, duplicate suppression, remote tombstone, restart and stale read, re-add and Extras passed');
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
