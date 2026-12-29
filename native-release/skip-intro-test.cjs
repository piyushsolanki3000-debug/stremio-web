const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const directory=process.argv[2];
const html=fs.readFileSync(path.join(directory,'index.html'),'utf8');
const start=html.indexOf('var liteCatalogSegments=Object.create(null);');
const end=html.indexOf('function litePlaybackSegments(',start);
assert.ok(start>=0&&end>start);
const loaded=[];
const context={piData(action,video,done){
  assert.equal(action,'playbackSegments');
  loaded.push(video);
  const shard=video.split(':')[0].slice(-2);
  const catalogue=JSON.parse(fs.readFileSync(path.join(directory,'segments',shard+'.json'),'utf8'));
  done(null,catalogue[video]||null);
},liteUpdateSkip(){},nativeUIKitConfigure(){},nativeUIKitOnline:true};
vm.createContext(context);
vm.runInContext(html.slice(start,end),context);
function load(item,video,meta){
  const record={item,video,mediaType:'series'};
  context.playingRecord=record;
  context.liteLoadCatalogSegments(record,meta);
  return record.catalogSegments;
}
const direct=load('tt0898266','tt0898266:10:2');
assert.ok(direct&&direct.intro&&direct.intro[1]>direct.intro[0]);
assert.equal(load('tmdb:tv:1418','tmdb:tv:1418:10:2',{episodeIdentity:'tt0898266'}),direct);
assert.equal(load('tmdb:tv:1418','tt1234567:10:2',{episodeIdentity:'tt0898266'}),undefined);
assert.deepEqual(loaded,['tt0898266:10:2']);
console.log('Bundled Skip Intro catalogue resolves IMDb and mapped TMDB episodes offline.');
