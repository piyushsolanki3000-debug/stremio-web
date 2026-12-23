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
