const assert=require('node:assert/strict');
const policy=require('./ipad-progress');
const video='tt0000001:7:10',at='2026-12-24T12:00:00Z';
const done={type:'series',_id:'tt0000001',piEpisodes:{[video]:true},
  piHistory:[{video,at}],state:{video_id:video,duration:2520000,timeOffset:0}};
const stale={type:'series',_id:done._id,piProgressAt:'2026-12-24T13:00:00Z',state:{video_id:video,duration:2520000,timeOffset:1620000}};
assert.equal(policy.unfinished({...done,state:stale.state}),false);
assert.equal(policy.reconcile(done,stale,{...done,state:{...stale.state}}).state.timeOffset,0);
const earlier={...stale,piPlayback:{video,session:'one',sequence:1,started:Date.parse(at)+5000}};
const rewind={...earlier,state:{...stale.state,timeOffset:50000},piPlayback:{...earlier.piPlayback,sequence:2,replay:true}};
const replay=policy.reconcile(rewind,earlier,{...done,state:{...earlier.state}});
assert.equal(replay.state.timeOffset,50000);
assert.equal(policy.unfinished(replay),true);
assert.equal(policy.evidence({...done,piEpisodes:{[video]:false}},video).watched,false);
const rec={};
policy.observe(rec,2420,5000);
assert.equal(policy.credits(rec,2420,2520,0),false);
for(let i=1;i<=10;i++)policy.observe(rec,2420+i,5000+i*1000);
assert.equal(policy.credits(rec,2430,2520,0),true);
assert.equal(policy.credits(rec,2430,2520,2440),false);
policy.observe(rec,2500,16000);
assert.equal(policy.credits(rec,2500,2520,0),false);
assert.equal(policy.credits({pixaContinuous:12},55,60,0),false);
console.log('Finale evidence, stale progress, explicit unwatched, genuine replay and continuous credits passed.');

const season = Array.from({length:10},(_,episode)=>'tt0000001:7:'+(episode+1));
const history = {piEpisodes:{[season[6]]:true,[season[7]]:true,[season[1]]:false},
  piHistory:[{video:season[8],at},{video:season[1],at}]};
const seasonWatched = policy.watchedMap(history,season,{[season[0]]:true,[season[1]]:true});
assert.deepEqual(season.filter(id=>seasonWatched[id]),[season[0],season[6],season[7],season[8]]);
assert.equal(policy.nextEpisode(season,season[8],seasonWatched),season[9]);
assert.equal(policy.nextEpisode(season,season[9],seasonWatched),null);
assert.equal(policy.nextEpisode(season.concat('tt0000001:8:1'),season[9],seasonWatched),'tt0000001:8:1');
assert.equal(policy.nextEpisode([],season[9],seasonWatched),null);
console.log('Season counts, explicit overrides, and next released episode boundaries passed.');

const aliasHistory={...history,_id:done._id,type:'series',piTMDB:321,
  piHistory:[{video:'tmdb:tv:321:7:9',at},{video:'tmdb:tv:999:7:10',at}]};
assert.equal(policy.watchedMap(aliasHistory,season,{})[season[8]],true);
assert.equal(policy.watchedMap(aliasHistory,season,{})[season[9]],undefined);
assert.equal(policy.evidence(aliasHistory,season[8]).watched,true);
assert.equal(policy.evidence({...aliasHistory,piEpisodes:{[season[8]]:false}},season[8]).watched,false);

const recovered = policy.historyEpisodes(aliasHistory);
assert.deepEqual(recovered.map(row=>row.episode).sort(),[7,8,9]);
assert.equal(recovered.find(row=>row.episode===9).at,at);
assert.equal(recovered.find(row=>row.episode===7).at,'');
assert.deepEqual(policy.historyEpisodes(aliasHistory),recovered);
