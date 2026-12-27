const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('pi/cloud.js', 'utf8');
const scheduler = source.slice(source.indexOf('var piCloudAgain='), source.indexOf("piButton(piCloudCard,'Connect'"));
const listeners = {};
const timers = new Map();
let next = 0;
let runs = 0;
const fixture = {
  piCloudEnabled: true, piApplyingCloudSettings: false, piCloudTimer: null,
  piCloudBusy: false, piCloudBackoff: 0, piCloudStatus: {}, piCloudReadStatus() {},
  document: {hidden:false, addEventListener(name, callback) {listeners[name] = callback;}},
  window: {addEventListener(name, callback) {listeners[name] = callback;}},
  setTimeout(work, delay) { timers.set(++next,{work,delay}); return next; },
  clearTimeout(id) {timers.delete(id);},
  piRunSync() {runs++;}
};
vm.createContext(fixture);
vm.runInContext(scheduler, fixture);
function drain(expectedDelay) {
  assert.equal(timers.size,1);
  const [id, job] = timers.entries().next().value;
  assert.equal(job.delay,expectedDelay);
  timers.delete(id);
  job.work();
}
for (let i=0;i<30;i++) fixture.piCloudSchedule();
drain(12000);
assert.equal(runs,1);
fixture.piCloudSchedule();
listeners.visibilitychange();
drain(0);
assert.equal(runs,2);
fixture.piCloudSchedule();
fixture.document.hidden=true;
drain(12000);
assert.equal(runs,2);
fixture.piCloudSchedule(true);
drain(0);
assert.equal(runs,3);
fixture.document.hidden=false;
fixture.piCloudBusy=true;
listeners.online();
drain(0);
assert.equal(runs,3);
assert.equal(fixture.piCloudAgain,true);
assert.equal(timers.size,0);
console.log('Native sync scheduling: burst coalescing, foreground priority, background checkpoint and in-flight deduplication passed.');

// Run the production merge loop against a two-title store with a remote update.
async function verifyPartialSyncWrite(){
  const start=source.indexOf('function piSync(');
  const end=source.indexOf('function piRunSync(',start);
  const local=[{_id:'tt1',name:'Old title'},{_id:'tt2',name:'Other title'}];
  const remote={_id:'tt1',name:'Updated title'};
  const cache=new Map();
  const writes=[];
  const context={
    piProfile:'pi-local-v1',piCloudSettings:()=>({}),piCloudText:JSON.stringify,piClean:row=>row,
    piCloudMerge:(before,after)=>after,
    piNativeAsync:async(action,value)=>{
      if(action==='pendingGet')return {};
      if(action==='libraryGet')return local.slice();
      if(action==='libraryRemote'){
        assert.equal(JSON.stringify(value.expected),JSON.stringify(local));
        writes.push(Array.from(value.rows,row=>row._id));
        for(const row of value.rows)local[local.findIndex(item=>item._id===row._id)]=row;
      }
      return true;
    },
    piCloudHTTP:async(config,path,method,body)=>{
      if(method==='GET')return path.includes('revision=gt.0')?[{record_id:'tt1',revision:1,payload:remote}]:[];
      return body.p_rows.map(row=>({record_id:row.record_id,revision:2}));
    },
    localStorage:{getItem:key=>cache.get(key)||null,setItem:(key,value)=>cache.set(key,value)},
    piApplyCloudSettings(){},liteNativeIsolating:()=>true,
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start,end),context);
  const config={origin:'fixture',owner:'test'};
  await context.piSync(config,{access_token:'fixture'});
  await context.piSync(config,{access_token:'fixture'});
  assert.deepEqual(writes,[['tt1'],[]]);
  assert.equal(local[1].name,'Other title');
  console.log('Cloud reconcile writes only changed title rows and preserves unrelated library entries.');
}
verifyPartialSyncWrite().catch(error=>{console.error(error);process.exitCode=1;});
