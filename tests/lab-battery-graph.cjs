const { chromium } = require('playwright-core');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const html = fs.readFileSync(process.argv[2], 'utf8');
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--no-sandbox']
  });
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => route.request().url() === 'https://lab.test/'
      ? route.fulfill({contentType: 'text/html', body: html}) : route.abort());
    await page.addInitScript(() => {
      window.liteNativeUIKit = true;
      Object.defineProperty(window, 'webkit', {
        value: {messageHandlers: {stremioMedia: {postMessage() {}}}}
      });
    });
    await page.goto('https://lab.test/', {waitUntil: 'domcontentloaded'});
    const graph = await page.evaluate(() => {
      liteBatteryReport({enabled: true, version: '0.5.6 Build 6', totals: {
        '0.5.6 Build 6 · Apple samples': {seconds: 2394, drain: 10, eligibleSessions: 1, sessions: 1},
        '0.5.5 Build 5': {seconds: 3600, drain: 30, sessions: 1}
      }});
      return document.getElementById('batteryResults').textContent;
    });
    assert.match(graph, /Current v0\.5\.6 Build 6 · 15\.0%\/hr/);
    assert.match(graph, /40 combined unplugged playback minutes/);
    assert.match(graph, /Apple samples.*Everyday 15\.0%\/hr · Controlled Unavailable/);
    assert.doesNotMatch(graph, /Insufficient measured drain/);
    console.log('Paused Apple-renderer everyday data appears in the current-build graph');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
