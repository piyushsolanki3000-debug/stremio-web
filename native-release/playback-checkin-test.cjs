const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
let clock=0, enabled=true, closes=0, menu=null, due;
const player={hidden:false}, close={click(){closes++;}};
const record={native:{token:'one',phase:'ready',time:0}};
const context=vm.createContext({
  window:{liteNativePlayback(token,event,time){record.native.time=time;}},
  document:{hidden:false,addEventListener(){}}, performance:{now:()=>clock},
  playingRecord:record,nativeUIKitOnline:true,nativeUIKitMenuType:'',
  el:id=>id==='player'?player:close, pref:()=>enabled, putPref(){}, piSettingsCard(){}, pixaCheck(){},
  nativeUIKitRow:(rows,title,action)=>rows.push({title,action}),
  nativeUIKitSendMenu:next=>{menu=next;},
  nativeUIKitStopMenu(){context.nativeUIKitMenuType='';},nativeUIKitPost(){},
  setTimeout(fn,ms){due={fn,ms};return 1;},clearTimeout(){},setInterval(){return 2;},clearInterval(){},
});
const source=fs.readFileSync(require.resolve('./pixa-playback-checkin.js'),'utf8');
vm.runInContext(source,context);
const playback=(position,sequence=0)=>context.window.liteNativePlayback('one','progress',position,4000,sequence);
for(let second=0;second<=3600;second++){clock=second*1000;playback(second);}
assert.equal(menu.title,'Still watching?');
assert.equal(due.ms,60000);
menu.rows[0].action();
assert.equal(closes,0);
for(let second=3601;second<=7201;second++){clock=second*1000;playback(second);}
due.fn();
assert.equal(closes,1);
assert.equal(record.pixaCheckInExpired,true);
const sample=(token,sequence,at,position)=>({token,sequence,at,position});
assert.equal(context.pixaPlaybackSeconds(sample('one',0,0,1),sample('one',1,1000,40)),0);
assert.equal(context.pixaPlaybackSeconds(sample('one',0,0,1),sample('one',0,1000,1)),0);
assert.equal(context.pixaPlaybackSeconds(sample('one',0,0,1),sample('one',0,9000,10)),0);
console.log('Playback check-in counts active playback, resets on confirmation, and closes after a timeout.');
