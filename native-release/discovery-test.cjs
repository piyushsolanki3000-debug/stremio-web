const assert = require('node:assert/strict');
const policy = require('../pi/discovery-core.js');
const opts = {languages:['en'], unknown:false, excluded:{}, baseline:''};
const movie = {_id:'tt42',piLiked:true,piWatched:true,removed:false,state:{timeOffset:120000}};
assert.ok(policy.signal(movie,'en',opts)>40);
assert.equal(policy.signal(movie,'hi',opts),0);
assert.equal(policy.signal(movie,undefined,opts),0);
assert.equal(policy.signal({...movie,removed:true,piLiked:false,piWatched:false,state:{timeOffset:500}},'en',opts),0);
assert.equal(policy.signal(movie,'en',{...opts,excluded:{tt42:true}}),0);
assert.ok(policy.signal(movie,'en',opts)>0);
assert.equal(policy.signal({...movie,_mtime:'2026-12-01'},'en',{...opts,baseline:'2026-11-01'}),0);
assert.equal(policy.signal(movie,'hi',{...opts,languages:['en','hi']})>0,true);
assert.ok(policy.query('movie','US',8,false).includes('watch_region=US&with_watch_providers=8'));
assert.ok(policy.query('tv','US',49,true).includes('with_networks=49'));
assert.equal(policy.query('movie','US',49,true),'');
assert.ok(!policy.query('tv','US',49,true).includes('watch_region'));
const a={region:{at:'2026-01-01',value:'US'},language:{at:'2026-01-03',value:'en'}};
const b={region:{at:'2026-01-02',value:'GB'},language:{at:'2026-01-01',value:'hi'}};
const merged=policy.mergeSettings(a,b);
assert.equal(merged.region.value,'GB');
assert.equal(merged.language.value,'en');
assert.deepEqual(merged,policy.mergeSettings(b,a));
assert.deepEqual(merged,policy.mergeSettings({},merged));
assert.equal(movie.state.timeOffset,120000);
console.log('Language eligibility, explicit seed exclusion, reset boundary, provider/network separation and per-field merge passed.');

assert.ok(policy.query('tv','US',350,false).includes('with_watch_monetization_types=flatrate'));
const availability={results:{US:{flatrate:[{provider_id:350}],rent:[{provider_id:9}],buy:[{provider_id:10}]},GB:{flatrate:[{provider_id:9}]}}};
assert.equal(policy.included(availability,'US',350),true);
assert.equal(policy.included(availability,'US',9),false);
assert.equal(policy.included(availability,'US',10),false);
assert.equal(policy.included(availability,'GB',350),false);
assert.equal(policy.included(availability,'GB',9),true);
assert.equal(policy.included({},'US',350),false);
for(const tag of ['en','eng','en-GB','EN_us','English'])assert.equal(policy.englishAudio(tag),true);
for(const tag of ['','und','fr-CA','Bengali'])assert.equal(policy.englishAudio(tag),false);

// Exercise the production personal record sanitizer without a device bridge.
const fs=require('node:fs'), vm=require('node:vm');
const personal=fs.readFileSync(require.resolve('../pi/independence.js'),'utf8');
const cleaner=personal.slice(personal.indexOf('function piText('), personal.indexOf('function piPut('));
const preference=personal.slice(personal.indexOf('function piPreference('),personal.indexOf('function piThumb('));
const clean=vm.runInNewContext(cleaner+preference+'\npiClean');
const piEpisodes={}, piHistory=[];
for(let index=1;index<=1501;index++){
  const video='tt123:1:'+index;
  piEpisodes[video]=index%2===0;
  piHistory.push({video,at:'2025-01-01T00:00:00.000Z'});
}
const sanitized=clean({_id:'tt123',type:'series',piEpisodes,piHistory});
assert.equal(Object.keys(sanitized.piEpisodes).length,1501);
assert.equal(sanitized.piEpisodes['tt123:1:1501'],false);
assert.equal(sanitized.piHistory.length,1501);
assert.ok(Buffer.byteLength(JSON.stringify(sanitized))<256*1024);
console.log('Personal record preserves 1,501 episode decisions and dated history records within 256 KiB.');

const clearedEpisode='tt123:10:2';
const otherEpisode='tt123:10:1';
const earlier='2025-01-10T00:00:00.000Z';
const clearance='2025-01-11T00:00:00.000Z';
const later='2025-01-12T00:00:00.000Z';
const priorRow={_id:'tt123',type:'series',piLiked:true,piProgressAt:earlier,
  piEpisodes:{[otherEpisode]:true,[clearedEpisode]:true},
  state:{video_id:clearedEpisode,timeOffset:1200,duration:2000,lastWatched:earlier},
  piHistory:[{video:otherEpisode,at:earlier},{video:clearedEpisode,at:earlier}],
  piHistoryCleared:{[clearedEpisode]:clearance}};
const cleared=clean(priorRow);
assert.equal(cleared.piEpisodes[clearedEpisode],false);
assert.equal(cleared.piEpisodes[otherEpisode],true);
assert.equal(cleared.state.timeOffset,0);
assert.equal(cleared.piHistory.length,1);
assert.equal(cleared.piLiked,true);
const rewatched=clean({...priorRow,piHistory:[...priorRow.piHistory,{video:clearedEpisode,at:later}]});
assert.equal(rewatched.piEpisodes[clearedEpisode],true);
assert.equal(rewatched.piHistory.length,2);
console.log('History clear removes earlier records and resume state while preserving other episodes and later rewatches.');
