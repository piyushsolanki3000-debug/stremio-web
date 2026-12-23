/* Keep storage independent even if both previews share a Pages origin. */
var pixaStorage={
  getItem:function(key){try{return window.localStorage.getItem('pixa:'+key);}catch(error){return null;}},
  setItem:function(key,value){window.localStorage.setItem('pixa:'+key,value);},
  removeItem:function(key){try{window.localStorage.removeItem('pixa:'+key);}catch(error){}}
};
var pixaDB=new Promise(function(resolve,reject){
  if(!window.indexedDB){reject(new Error('Persistent personal storage requires IndexedDB.'));return;}
  var open=indexedDB.open('pixa-independent-v1',1);
  open.onupgradeneeded=function(){open.result.createObjectStore('profiles');};
  open.onerror=open.onblocked=function(){reject(new Error('Could not open Pixa storage. Check browser permissions or close an older Pixa tab.'));};
  open.onsuccess=function(){resolve(open.result);};
});
pixaDB.catch(function(){});

function pixaCanonical(value){
  return JSON.stringify(value,function(key,entry){
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return entry;
    var ordered=Object.create(null);
    Object.keys(entry).sort().forEach(function(name){ordered[name]=entry[name];});
    return ordered;
  });
}
function pixaTransaction(write,operation){
  return pixaDB.then(function(db){
    return new Promise(function(resolve,reject){
      var tx=db.transaction('profiles',write?'readwrite':'readonly');
      var store=tx.objectStore('profiles'), read=store.get('pi-local-v1'), result, failure;
      tx.oncomplete=function(){resolve(result);};
      tx.onabort=tx.onerror=function(){reject(failure||new Error('Pixa could not save or read browser data.'));};
      read.onsuccess=function(){
        var profile=read.result||{records:[],pending:{},services:{}};
        try{
          result=operation(profile);
          if(write)store.put(profile,'pi-local-v1');
        }catch(error){failure=error;tx.abort();}
      };
    });
  });
}
function pixaStamp(){
  var bytes=new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.prototype.map.call(bytes,function(n){return ('0'+n.toString(16)).slice(-2);}).join('');
}
function pixaStore(action,value){
  var service=/^(addons|sync|subtitle|tmdb)(Get|Put)$/.exec(action);
  if(service)return pixaTransaction(service[2]==='Put',function(profile){
    var key=service[1],list=key==='addons';
    function valid(entry){return !!entry&&Array.isArray(entry)===list&&typeof entry==='object'&&JSON.stringify(entry).length<=524288;}
    if(service[2]==='Get')return profile.services[key]||(list?[]:{});
    if(!valid(value))throw new Error('Invalid service settings.');
    profile.services[key]=value;
    return true;
  });
  var writes=['libraryPut','libraryRestore','libraryRemote','pendingAck','transferApply'];
  return pixaTransaction(writes.indexOf(action)>=0,function(profile){
    var rows=profile.records, pending=profile.pending;
    if(action==='libraryGet')return rows;
    if(action==='pendingGet')return pending;
    if(action==='pendingAck'){
      Object.keys(value||{}).forEach(function(id){if(pending[id]===value[id])delete pending[id];});
      return true;
    }
    if(action==='transferApply'){
      var verified={};
      Object.keys(value).forEach(function(key){
        if(['addons','subtitle','tmdb','sync'].indexOf(key)<0)throw new Error('Invalid transfer service.');
        var current=profile.services[key]||(key==='addons'?[]:{});
        if(pixaCanonical(current)!==pixaCanonical(value[key].old)||(key==='sync'&&Object.keys(current).length))
          throw new Error('Settings changed while reviewing. Reopen the transfer file.');
        if(!value[key].next||JSON.stringify(value[key].next).length>524288)throw new Error('Invalid configuration.');
        verified[key]=value[key].next;
      });
      Object.keys(verified).forEach(function(key){profile.services[key]=verified[key];});
      return verified;
    }
    if(writes.indexOf(action)<0)throw new Error('This action is unavailable in this browser.');
    var source=action==='libraryRemote'?value.rows:value;
    if(!Array.isArray(source)||source.length>12000)throw new Error('Invalid library records.');
    if(action==='libraryRemote'&&pixaCanonical(rows)!==pixaCanonical(value.expected))
      throw new Error('Personal data changed during sync. Retry.');
    if(action==='libraryRestore')profile.preRestore=rows;
    var byID=Object.create(null);
    rows.forEach(function(row){byID[row._id]=row;});
    if(action==='libraryRestore'){
      // Preserve deletions for other devices rather than silently resurrecting entries.
      var included=Object.create(null);
      source.forEach(function(row){if(row&&row._id)included[row._id]=true;});
      rows.forEach(function(row){
        if(!included[row._id]){
          var now=new Date().toISOString();
          byID[row._id]=Object.assign({},row,{removed:true,temp:false,_mtime:now,piMembershipAt:now});
          pending[row._id]=pixaStamp();
        }
      });
    }
    source.forEach(function(row){
      if(!row||typeof row._id!=='string'||!(/^(tt\d+(?::\d+:\d+)?|tmdb:(movie|tv):\d+(?::\d+:\d+)?)$/).test(row._id))
        throw new Error('Invalid personal record identifier.');
      if(action!=='libraryRemote'&&pixaCanonical(byID[row._id])!==pixaCanonical(row))pending[row._id]=pixaStamp();
      byID[row._id]=row;
    });
    profile.records=Object.keys(byID).sort().map(function(id){return byID[id];});
    return true;
  });
}
