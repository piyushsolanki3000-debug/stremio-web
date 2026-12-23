const assert=require('node:assert/strict');
const plan=require('./episode-reconcile-core');
const id='tt1234567';
const video=(season,episode,released='2020-01-01')=>({id:id+':'+season+':'+episode,season,episode,released});
const episodes=[video(0,1),video(1,1),video(1,2),video(2,1),video(2,2),video(2,3,'2030-01-01'),video(2,4,'')];
const row={_id:id,type:'series',state:{video_id:id+':2:2',timeOffset:32700,duration:1800000,lastWatched:'2021-02-01'},
  piEpisodes:{[id+':1:2']:false},piHistory:[]};
const original=JSON.stringify(row);
assert.deepEqual(plan(row,episodes,{},[],'2026-01-01'),[id+':1:1',id+':2:1']);
assert.deepEqual(plan(row,episodes,{[id+':1:1']:true},[id+':2:1'],'2026-01-01'),[]);
assert.equal(JSON.stringify(row),original);
assert.deepEqual(plan({...row,state:{},piHistory:[{video:id+':2:2',at:'2021-01-01'}]},
  episodes,{},[],'2026-01-01'),[id+':1:1',id+':2:1',id+':2:2']);
assert.deepEqual(plan({...row,state:{video_id:'tt987:2:2',timeOffset:10000,duration:20000}},
  episodes,{},[],'2026-01-01'),[]);
assert.deepEqual(plan({...row,state:{video_id:id+':2:2',timeOffset:10,duration:20000}},
  episodes,{},[],'2026-01-01'),[]);
console.log('Episode reconciliation passed progress protection, explicit exclusions, specials, unknown/future dates, idempotence, and verified completion boundaries.');
