const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {readFile} = require('node:fs/promises');
const {resolve, extname} = require('node:path');
const {chromium} = require('playwright-core');
const directory = resolve(process.argv[2]);
const mime = {'.html':'text/html','.js':'application/javascript','.css':'text/css',
  '.png':'image/png','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'};

async function test() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    try {
      const file = resolve(directory, url.pathname.replace(/^\/pixa\//, '') || 'index.html');
      if (!url.pathname.startsWith('/pixa/') || !file.startsWith(directory + '/')) throw Error();
      response.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream');
      response.end(await readFile(file));
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  let browser;
  try {
    browser = await chromium.launch(process.env.CHROMIUM_PATH ? {
      executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']
    } : {});
    const context = await browser.newContext();
    await context.route('**/*', route =>
      route.request().url().startsWith('http://127.0.0.1:') ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/pixa/');
    await page.waitForFunction(() => navigator.serviceWorker.controller, {timeout:10000});
    assert.ok((await page.evaluate(() => navigator.serviceWorker.controller.scriptURL)).endsWith('/pixa/sw.js'));
    await page.evaluate(() => pixaStore('libraryPut', [{_id:'tt0100000',type:'movie',name:'Offline fixture'}]));
    await context.setOffline(true);
    await page.reload();
    assert.equal(await page.title(), 'Pixa — Your Personal Media Hub');
    assert.equal(await page.evaluate(async () => (await pixaStore('libraryGet'))[0]._id), 'tt0100000');
    console.log('Chromium: subpath worker, offline shell and local personal data passed');
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
