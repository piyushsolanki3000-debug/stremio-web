const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../native/lite-native.js'), 'utf8');
const start = script.indexOf('function nativeSource(st)');
const end = script.indexOf('function ipadCompatibility(st)', start);
assert(start >= 0 && end > start);
const preferences = {};
const context = {pref: (key, fallback) => preferences[key] ?? fallback};
vm.createContext(context);
vm.runInContext(script.slice(start, end), context);
const score = (source, provider = 'Example') =>
  context.nativeSourceRank(source, context.nativeSource(source), provider, 0, true);
const mp4 = {name: '1080p H.264', url: 'https://media.test/a.mp4'};
const mkv = {...mp4, url: 'https://media.test/a.mkv'};
assert(score(mp4) > score(mkv));
assert(score(mkv) > score({...mp4, name: '720p H.264'}));
assert(score({...mkv, requiresEmbeddedSubtitles: true}) > score(mp4));
assert.equal(score({...mp4, size: 30e9}), score(mp4));
assert(score({...mp4, videoBitrate: 20e6}) < score(mp4));
assert(score({...mp4, name: '1080p x265'}) < score(mkv));
preferences.lastGoodProvider = 'Known';
assert(score(mp4, 'Known') > score(mp4, 'New'));
console.log('Native source ranking checks passed');
