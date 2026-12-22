// Optional manual synchronization. The local repository operates without a cloud account.
function piNativeAsync(action,value){
  return new Promise(function(resolve,reject){
    piData(action,value,function(error,result){if(error)reject(error);else resolve(result);});
  });
}
function piCloudHTTP(config,path,method,body,token){
  return new Promise(function(resolve,reject){
    var x=new XMLHttpRequest();
    x.open(method,config.origin+path,true);
    x.timeout=18000;
    x.setRequestHeader('apikey',config.key);
    if(token)x.setRequestHeader('Authorization','Bearer '+token);
    if(body)x.setRequestHeader('Content-Type','application/json');
    x.onload=function(){
      if(x.status<200||x.status>=300){reject(new Error('Cloud request failed (HTTP '+x.status+').'));return;}
      try{resolve(JSON.parse(x.responseText));}catch(error){reject(new Error('Unexpected cloud response.'));}
    };
    x.onerror=x.ontimeout=function(){reject(new Error('Cloud connection unavailable. Local data is still available.'));};
    x.send(body?JSON.stringify(body):null);
  });
}
function piCloudConfig(origin,key){
  var url=piHTTPS(origin);
  if(!url||!/^[-a-z0-9]+\.supabase\.co$/.test(url.hostname)||url.pathname!=='/'||url.search||url.port||
     !key||key.length>1500||/\s/.test(key)||key.indexOf('sb_secret_')===0)return null;
  if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)){
    try{
      var claim=key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
      if(JSON.parse(atob(claim)).role!=='anon')return null;
    }catch(error){return null;}
  }
  return {origin:url.origin,key:key};
}
var piCloudCard=piSettingsCard('Cloud Synchronisation');
var piCloudStatus=node('p','Local only until you connect a Supabase account.',piCloudCard);
function piCloudField(title,type){
  var label=node('label',title,piCloudCard);
  var field=node('input','',label);field.type=type;field.autocomplete='off';
  return field;
}
var piCloudURL=piCloudField('Project HTTPS URL','url');
var piCloudKey=piCloudField('Publishable or anon key','password');
var piCloudEmail=piCloudField('Email','email');
var piCloudPassword=piCloudField('Password','password');
var piCloudBusy=false;
function piCloudRun(work){
  if(piCloudBusy||liteNativeIsolating())return;
  piCloudBusy=true;piCloudStatus.textContent='Working…';
  Promise.resolve().then(work).then(function(message){
    piCloudBusy=false;piCloudStatus.textContent=message;
  },function(error){
    piCloudBusy=false;piCloudStatus.textContent=error.message;
  });
}
piButton(piCloudCard,'Connect',function(){
  var config=piCloudConfig(piCloudURL.value.trim(),piCloudKey.value.trim());
  var credentials={email:piCloudEmail.value.trim(),password:piCloudPassword.value};
  piCloudPassword.value='';
  if(!config||!credentials.email||!credentials.password){piCloudStatus.textContent='Enter a project URL, public key and account credentials.';return;}
  piCloudRun(function(){
    return piCloudHTTP(config,'/auth/v1/token?grant_type=password','POST',credentials).then(function(session){
      if(!session.user||!session.refresh_token)throw new Error('Invalid authentication response.');
      config.owner=session.user.id;config.refresh=session.refresh_token;
      return piNativeAsync('syncGet',null).then(function(previous){
        if(previous.owner&&(previous.owner!==config.owner||previous.origin!==config.origin))
          throw new Error('This local profile is already linked to a different cloud account or project.');
        return piNativeAsync('syncPut',config);
      });
    }).then(function(){return 'Connected. Choose Sync Now to reconcile personal records.';});
  });
});
piButton(piCloudCard,'Disconnect',function(){
  piCloudRun(function(){return piNativeAsync('syncGet',null).then(function(config){
    return piNativeAsync('syncPut',config.owner?{owner:config.owner,origin:config.origin}:{});
  }).then(function(){return 'Local only. Personal records are kept.';});});
});
function piCloudSettings(){
  var prefs=piPreferences();
  prefs.piLanguages=pref('piLanguages','en');
  prefs.piGenres=pref('piGenres','');
  prefs.piDismissed=pref('piDismissed',{});
  return prefs;
}
function piApplyCloudSettings(prefs){
  if(!prefs||typeof prefs!=='object')return;
  ['piLanguages','piGenres','piDismissed','preferredProvider','posterMode','homeLayout','hideCompleted','shelfOrder','hiddenShelves']
    .forEach(function(key){if(Object.prototype.hasOwnProperty.call(prefs,key))putPref(key,prefs[key]);});
}
function piCloudMerge(local,remote){
  // Merge using record timestamps and union viewing history. The seek offset is never a tie-breaker.
  var now=local&&local._mtime||'';
  return piMerge([remote],local?[local]:[]).records.find(function(row){return row._id===remote._id;})||
    (now?local:null);
}
function piSync(config,session){
  var key='piSync:'+config.origin+':'+config.owner;
  var saved=JSON.parse(localStorage.getItem(key)||'{}');
  var cursor=Number(saved.cursor)||0, known=saved.known||{};
  var knownSettings=known['@settings']||{};
  var prefs=piCloudSettings(), prefsText=JSON.stringify(prefs);
  var settingsStamp=prefsText===knownSettings.text?knownSettings.stamp:new Date().toISOString();
  var records=Object.create(null), original='', received=0, needsRetry=false;
  var token=session.access_token;
  function pull(){
    var path='/rest/v1/pi_records?select=record_id,revision,payload&profile=eq.'+encodeURIComponent(piProfile)+
      '&revision=gt.'+cursor+'&order=revision.asc&limit=100';
    return piCloudHTTP(config,path,'GET',null,token).then(function(rows){
      if(!Array.isArray(rows))throw new Error('Unexpected cloud records.');
      rows.forEach(function(row){
        if(!Number.isSafeInteger(row.revision)||row.revision<=cursor)return;
        cursor=row.revision;received++;
        if(row.record_id==='@settings'){
          var remote=row.payload;
          if(remote.stamp>=settingsStamp||!knownSettings.stamp){
            prefs=remote.prefs;settingsStamp=remote.stamp;
          }
          known[row.record_id]={revision:row.revision,text:JSON.stringify(remote.prefs),stamp:remote.stamp};
        }else{
          var record=piClean(row.payload);
          if(!record||record._id!==row.record_id)return;
          records[record._id]=piCloudMerge(records[record._id],record);
          known[record._id]={revision:row.revision,text:JSON.stringify(record)};
        }
      });
      return rows.length===100?pull():null;
    });
  }
  return piNativeAsync('libraryGet',null).then(function(items){
    original=JSON.stringify(items);
    items.forEach(function(item){var row=piClean(item);if(row)records[row._id]=row;});
    return pull();
  }).then(function(){
    var rows=Object.keys(records).map(function(id){return records[id];});
    var pending=rows.filter(function(row){return !known[row._id]||known[row._id].text!==JSON.stringify(row);})
      .map(function(row){return {record_id:row._id,revision:(known[row._id]||{}).revision||0,payload:row};});
    var settings=known['@settings']||{};
    if(settings.text!==JSON.stringify(prefs))
      pending.push({record_id:'@settings',revision:settings.revision||0,payload:{stamp:settingsStamp,prefs:prefs}});
    // Persist imported state before uploading so an interrupted transfer can be repeated.
    return piNativeAsync('libraryGet',null).then(function(latest){
      if(liteNativeIsolating()||JSON.stringify(latest)!==original)
        throw new Error('Personal data changed during sync. Choose Sync Now to retry.');
      return piNativeAsync('libraryPut',rows);
    }).then(function(){
      piApplyCloudSettings(prefs);
      function push(){
        if(!pending.length)return null;
        var batch=pending.splice(0,60);
        return piCloudHTTP(config,'/rest/v1/rpc/pi_push','POST',{p_profile:piProfile,p_rows:batch},token)
          .then(function(results){
            if(!Array.isArray(results)||results.length!==batch.length)throw new Error('Unexpected cloud acknowledgement.');
            results.forEach(function(result,index){
              if(result.conflict){needsRetry=true;return;}
              var sent=batch[index];
              if(result.record_id!==sent.record_id||!Number.isSafeInteger(result.revision))throw new Error('Invalid cloud acknowledgement.');
              known[sent.record_id]=sent.record_id==='@settings'?
                {revision:result.revision,text:JSON.stringify(sent.payload.prefs),stamp:sent.payload.stamp}:
                {revision:result.revision,text:JSON.stringify(sent.payload)};
            });
            return push();
          });
      }
      return Promise.resolve(push()).then(function(){
        localStorage.setItem(key,JSON.stringify({cursor:cursor,known:known,last:new Date().toISOString()}));
        piReload();
        return needsRetry?'Concurrent change detected. Choose Sync Now again to merge it.':
          'Synced '+received+' incoming changes · '+new Date().toLocaleString();
      });
    });
  });
}
piButton(piCloudCard,'Sync Now',function(){
  piCloudRun(function(){
    return piNativeAsync('syncGet',null).then(function(config){
      if(!config.refresh)return 'Local only. Connect an account first.';
      return piCloudHTTP(config,'/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:config.refresh})
        .then(function(session){
          if(!session.user||session.user.id!==config.owner||!session.refresh_token||!session.access_token)
            throw new Error('Cloud session did not match the connected account.');
          config.refresh=session.refresh_token;
          return piNativeAsync('syncPut',config).then(function(){return piSync(config,session);});
        });
    });
  });
});
