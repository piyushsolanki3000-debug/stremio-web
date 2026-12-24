const assert=require('node:assert/strict');
const discovery=require('./intelligent-discovery');
const date=Date.UTC(2026,0,1), day=discovery.dayMs;
for(const kind of ['movie','tv']){
  const today=discovery.rotation(kind,date,'home',4);
  const tomorrow=discovery.rotation(kind,date+day,'home',4);
  assert.equal(today.length,4);
  assert.ok(today.every(rule=>rule.kind===kind));
  assert.deepEqual(discovery.rotation(kind,date+500,'home',4),today);
  assert.equal(today.filter(rule=>tomorrow.some(other=>other.name===rule.name)).length,3);
  assert.notDeepEqual(discovery.rotation(kind,date+day*7,'home',4),today);
}
const rows=(type,n)=>Array.from({length:n},(_,i)=>({id:type+':'+i}));
const films=rows('movie',9), shows=rows('tv',9), picks=discovery.picks(films,shows,date);
assert.equal(new Set(picks.map(row=>row.id)).size,10);
assert.equal(picks.filter(row=>row.id.startsWith('tv:')).length,5);
assert.deepEqual(discovery.picks(films,shows,date+500),picks);
assert.equal(discovery.picks([],shows,date).length,9);
const art=[{id:1,backdrop_path:'/1.jpg'},{id:2,backdrop_path:'/2.jpg'},{id:3}];
const first=discovery.artwork(art,100,'action',{});
assert.notEqual(discovery.artwork(art,101,'action',{}),first);
assert.notEqual(discovery.artwork(art,100,'action',{[first.backdrop_path]:true}),first);
assert.equal(discovery.artwork([{id:4}],100,'action',{}),null);
console.log('Daily picks, daily and weekly category rotation, and representative artwork passed.');
