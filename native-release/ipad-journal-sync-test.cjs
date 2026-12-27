const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { randomUUID, webcrypto } = require('node:crypto');

async function main(){
  const local=new Map(), cloud=new Map(), settings=new Map();
  let revision=0, pages=0;
  const id=randomUUID(), second=randomUUID(), unchanged=randomUUID();
  const session=randomUUID();
  function remote(row){cloud.set(row.id,{record_id:row.id,revision:++revision,payload:row});}
  for(let i=0;i<110;i++)remote({id:randomUUID(),session,stamp:i+1});
  remote({id,session,stamp:120,deleted:true});
  local.set(id,{id,session,stamp:121,dirty:true});
  local.set(second,{id:second,session:randomUUID(),stamp:122,dirty:true});
  local.set(unchanged,{id:unchanged,session,stamp:124,dirty:false});
  function merge(row){
    const existing=local.get(row.id);
    if(!existing||Number(!!row.deleted)>Number(!!existing.deleted)||
      (!!row.deleted===!!existing.deleted&&row.stamp>existing.stamp))
      local.set(row.id,{...row,dirty:false});
  }
  const context={Date,window:{crypto:webcrypto,addEventListener(){}},document:{addEventListener(){}},
    piProfile:'pi-local-v1',localStorage:{getItem:k=>settings.get(k),setItem:(k,v)=>settings.set(k,v)},
    piNativeAsync:async(action,rows)=>{
      if(action==='journalRemote'){rows.forEach(merge);return true;}
      if(action==='journalPending')return [...local.values()].filter(row=>row.dirty).slice(0,60);
      if(action==='journalAck'){
        rows.forEach(row=>{const current=local.get(row.id);if(current.stamp===row.stamp)current.dirty=false;});return true;
      }
      throw new Error(action);
    },
    piCloudHTTP:async(config,url,method,body)=>{
      if(method==='POST'){
        assert.equal(body.p_profile,'pi-local-v1-journal-v1');
        return body.p_rows.map(entry=>{
          assert.equal(cloud.get(entry.record_id)?.revision||0,entry.revision);
          remote(entry.payload);return cloud.get(entry.record_id);
        });
      }
      assert.match(url,/profile=eq\.pi-local-v1-journal-v1/);
      if(url.includes('revision=gt.')){
        pages++;
        return [...cloud.values()].filter(row=>row.revision>Number(url.match(/revision=gt\.(\d+)/)[1]))
          .sort((a,b)=>a.revision-b.revision).slice(0,100);
      }
      return url.match(/in\.\(([^)]+)\)/)[1].split(',').map(key=>cloud.get(key)).filter(Boolean);
    }};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve('./ipad-journal.js'),'utf8'),context);
  const sync=()=>context.pixaJournal.sync({origin:'fixture',owner:'test'},{access_token:'fixture'});
  await sync();
  assert.ok(pages>=2);
  assert.equal(local.get(id).deleted,true);
  assert.equal(cloud.get(second).payload.id,second);
  assert.equal(local.get(second).dirty,false);
  assert.equal(local.get(unchanged).stamp,124);
  const count=local.size;
  await sync();
  assert.equal(local.size,count);
  assert.equal(context.pixaJournal.faults(),0);
  console.log('Production journal sync exercised with isolated fake transport: multi-page pull, tombstones, pending upload and duplicate delivery passed.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
