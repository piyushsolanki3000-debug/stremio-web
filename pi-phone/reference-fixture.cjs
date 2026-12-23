// Render matching synthetic artwork against both original bundled stylesheets.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright-core');
const [original,current,out]=process.argv.slice(2);
const art=(w,h)=>'data:image/svg+xml,'+encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 160 240" preserveAspectRatio="none"><rect width="160" height="240" fill="#374452"/><circle cx="80" cy="96" r="51" fill="#738d91"/><path d="M0 230L95 107L160 200V240H0Z" fill="#354c4f"/></svg>`);
function fixture(path,phone){
  const styles=fs.readFileSync(path,'utf8').split('</head>')[0].replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  const resume=Array.from({length:2},()=>`<div class="tile resumeTile"><div class="resumeCover"><img src="${art(270,152)}"><button class="resumePlay">▶</button><span class="resumeTrack"><div style="width:45%"></div></span></div><strong>Example series</strong><small>S1 E2 · 24 min left</small></div>`).join('');
  const posters=Array.from({length:5},()=>phone?
    `<button class="homeExtraTile piMediaCard"><span class="piArtFrame"><img class="piArtReady" src="${art(108,162)}"></span></button>`:
    `<div class="tile"><img src="${art(108,162)}"></div>`).join('');
  return styles.replace(/<html[^>]*>/,`<html class="${phone?'piPhone':'phone-native-navigation'}">`)+
    `</head><body><main id="homePanel"><h2>Continue Watching</h2><div id="continueList">${resume}</div><h2>Popular Movies</h2><div class="shelfRow">${posters}</div><h2>Top Rated Movies</h2><div class="shelfRow">${posters}</div></main></body></html>`;
}
(async()=>{
  const browser=process.env.PW_ENGINE==='webkit'?await webkit.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:812,height:831}});
    await page.setContent('<body style="margin:0;display:flex;background:#262626;gap:12px;padding:7px;color:white;font:16px system-ui"></body>');
    for(const [name,path,phone] of [['Original Stremio Lite iPhone',original,false],['PI iPhone Build 5',current,true]]){
      await page.evaluate(({name,html})=>{
        const panel=document.createElement('section'),label=document.createElement('div'),frame=document.createElement('iframe');
        label.textContent=name;label.style.padding='5px 0 10px';panel.append(label);
        frame.style.cssText='border:0;width:393px;height:780px;background:black';frame.srcdoc=html;
        panel.append(frame);document.body.append(panel);
      },{name,html:fixture(path,phone)});
      const frame=page.frameLocator('iframe').last();
      for(const [selector,width,height,radius] of [['.shelfRow img',108,162,'10px'],['.resumeCover',270,152,'12px']]){
        const node=frame.locator(selector).first();
        await node.waitFor();
        const {width:w,height:h}=await node.boundingBox();
        assert.equal(Math.round(w),width);
        assert.equal(Math.round(h),height);
        assert.equal(await node.evaluate(el=>getComputedStyle(el).borderTopLeftRadius),radius);
      }
    }
    await page.screenshot({path:out});
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
