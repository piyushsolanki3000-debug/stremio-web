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
      if(x.status<200||x.status>=300){
        var response={};
        try{response=JSON.parse(x.responseText)||{};}catch(error){}
        var endpoint=path.split('?')[0], code=String(response.code||response.error_code||'');
        if(!/^[A-Za-z0-9_]{1,32}$/.test(code))code='';
        var guidance=x.status===404&&endpoint.indexOf('/rest/v1/')===0?
          ' Run pi/supabase.sql in this project. Check public schema exposure and reload PostgREST.':'';
        reject(new Error(endpoint+' failed (HTTP '+x.status+(code?', '+code:'')+').'+guidance));return;
      }
      try{resolve(JSON.parse(x.responseText));}catch(error){reject(new Error('Unexpected cloud response.'));}
    };
    x.onerror=x.ontimeout=function(){reject(new Error('Cloud connection unavailable. Local data is still available.'));};
    x.send(body?JSON.stringify(body):null);
  });
}
function piCloudConfig(origin,key){
  var url=piHTTPS(origin);
  if(!url||!/^[-a-z0-9]+\.supabase\.co$/.test(url.hostname)||!/^\/(?:rest\/v1\/?|auth\/v1\/?)?$/.test(url.pathname)||url.search||url.port||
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
var piCloudBusy=false,piCloudEnabled=false,piCloudTimer=null,piCloudBackoff=0,piApplyingCloudSettings=false;
var piCloudAccount=node('p','Disconnected',piCloudCard);
var piCloudSummary=node('p','',piCloudCard);
function piCloudReadStatus(){
  return piNativeAsync('syncGet',null).then(function(config){
    piCloudEnabled=!!config.refresh;
    piCloudAccount.textContent=piCloudEnabled?'Authenticated account: '+(config.email||config.owner):'Disconnected · local only';
    var key='piSync:'+config.origin+':'+config.owner;
    var saved={};
    try{saved=JSON.parse(localStorage.getItem(key)||'{}');}catch(e){}
    return piNativeAsync('pendingGet',null).then(function(pending){
      var last=saved.last?new Date(saved.last).toLocaleString():'Never';
      piCloudSummary.textContent='Last successful sync: '+last+' · Pending: '+Object.keys(pending||{}).length+
        ' · Uploaded: '+(saved.uploaded||0)+' · Downloaded: '+(saved.received||0)+
        ' · Revision: '+(saved.cursor||0)+' · Last run: '+piCloudDuration+' ms'+
        ' · Last upload: '+(piCloudLastUpload||saved.lastUpload||'Never')+
        ' · Last download: '+(piCloudLastDownload||saved.lastDownload||'Never');
    });
  }).catch(function(){piCloudAccount.textContent='Could not open sync configuration.';});
}
piCloudCard.piRender=piCloudReadStatus;
var piCloudAgain=false,piCloudLastUpload='',piCloudLastDownload='',piCloudDuration=0;
function piCloudSchedule(immediate){
  if(!piCloudEnabled||piApplyingCloudSettings)return;
  if(immediate===true){clearTimeout(piCloudTimer);piCloudTimer=null;}
  if(piCloudTimer!==null)return;
  piCloudTimer=setTimeout(function(){
    piCloudTimer=null;
    if(document.hidden&&immediate!==true)return;
    if(piCloudBusy){piCloudAgain=true;return;}
    piRunSync();
  },immediate===true?0:piCloudBackoff||12000);
}
document.addEventListener('visibilitychange',function(){
  if(!document.hidden)piCloudSchedule(true);
});
window.addEventListener('focus',function(){piCloudSchedule(true);});
window.addEventListener('online',function(){piCloudSchedule(true);});
function piCloudRun(work){
  if(piCloudBusy)return;
  piCloudBusy=true;piCloudStatus.textContent='Working…';
  var started=Date.now();
  function finish(message){
    piCloudDuration=Date.now()-started;
    piCloudBusy=false;piCloudStatus.textContent=message;piCloudReadStatus();
  }
  Promise.resolve().then(work).then(function(message){
    piCloudBackoff=0;finish(message);
    if(piCloudAgain){piCloudAgain=false;piCloudSchedule();}
  },function(error){
    piCloudAgain=false;finish(error.message);
    if(!/HTTP 4(?:0[0134]|22)/.test(error.message)){
      piCloudBackoff=Math.min(piCloudBackoff?piCloudBackoff*2:30000,300000);
      piCloudSchedule();
    }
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
      config.owner=session.user.id;config.email=session.user.email||credentials.email;config.refresh=session.refresh_token;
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
  var discovery=pref('pixaDiscoveryV1',{});
  if(Object.keys(discovery).length)prefs.pixaDiscoveryV1=discovery;
  return prefs;
}
function piApplyCloudSettings(prefs){
  if(!prefs||typeof prefs!=='object')return;
  if(prefs.pixaDiscoveryV1){
    var local=pref('pixaDiscoveryV1',{});
    var merged=pixaDiscovery.mergeSettings(local,prefs.pixaDiscoveryV1);
    if(piCloudText(local)!==piCloudText(merged)){
      putPref('pixaDiscoveryV1',merged);
      pixaInvalidateDiscovery();
    }
  }
  ['piLanguages','piGenres','piDismissed','preferredProvider','posterMode','homeLayout','hideCompleted','shelfOrder','hiddenShelves']
    .forEach(function(key){if(Object.prototype.hasOwnProperty.call(prefs,key))putPref(key,prefs[key]);});
}
function piCloudText(value){
  function canonical(item){
    if(Array.isArray(item))return item.map(canonical);
    if(!item||typeof item!=='object')return item;
    var sorted=Object.create(null);
    Object.keys(item).sort().forEach(function(key){sorted[key]=canonical(item[key]);});
    return sorted;
  }
  return JSON.stringify(canonical(value));
}
function piCloudMerge(local,remote){
  var result=piMerge([remote],local?[local]:[]).records.find(function(row){return row._id===remote._id;});
  if(!local||!result)return result;
  if(piCloudText(piClean(local))===piCloudText(piClean(remote)))return piClean(local);
  function latest(field){
    return (remote[field]||remote._mtime||'')>(local[field]||local._mtime||'')?remote:local;
  }
  var member=latest('piMembershipAt'), preference=latest('piPreferenceAt'), progress=latest('piProgressAt');
  result.removed=member.removed;result.temp=member.temp;
  result.piMembershipAt=member.piMembershipAt||member._mtime;
  result.piPreference=piPreference(preference);result.piLiked=result.piPreference==='liked';
  result.piPreferenceAt=preference.piPreferenceAt||preference._mtime;result.piLikedAt=preference.piLikedAt;
  result.piProgressAt=progress.piProgressAt||progress._mtime;
  ['video_id','timeOffset','duration','timeWatched'].forEach(function(field){
    if(progress.state&&Object.prototype.hasOwnProperty.call(progress.state,field))result.state[field]=progress.state[field];
  });
  return piClean(result);
}
function piSync(config,session){
  var key='piSync:'+config.origin+':'+config.owner;
  var saved=JSON.parse(localStorage.getItem(key)||'{}');
  var cursor=Number(saved.cursor)||0, known=saved.known||{};
  var dirty={}, ack={}, uploaded=0;
  var knownSettings=known['@settings']||{};
  var prefs=piCloudSettings(), prefsText=piCloudText(prefs);
  var settingsStamp=prefsText===knownSettings.text?knownSettings.stamp:new Date().toISOString();
  var records=Object.create(null), original=null, changed=Object.create(null), received=0, needsRetry=false;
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
          var combined=pixaDiscovery.mergeSettings(prefs.pixaDiscoveryV1,remote.prefs&&remote.prefs.pixaDiscoveryV1);
          if(remote.stamp>=settingsStamp||!knownSettings.stamp){
            prefs=Object.assign({},remote.prefs);settingsStamp=remote.stamp;
          }
          if(Object.keys(combined).length)prefs.pixaDiscoveryV1=combined;
          known[row.record_id]={revision:row.revision,text:piCloudText(remote.prefs),stamp:remote.stamp};
        }else{
          var record=piClean(row.payload);
          if(!record||record._id!==row.record_id)return;
          var previous=records[record._id], merged=piCloudMerge(previous,record);
          if(!previous||piCloudText(previous)!==piCloudText(merged))changed[record._id]=true;
          records[record._id]=merged;
          known[record._id]={revision:row.revision,text:piCloudText(record)};
        }
      });
      return rows.length===100?pull():null;
    });
  }
  return piNativeAsync('pendingGet',null).then(function(pending){
    dirty=pending||{};
    return piNativeAsync('libraryGet',null);
  }).then(function(items){
    original=items;
    items.forEach(function(item){var row=piClean(item);if(row)records[row._id]=row;});
    return pull();
  }).then(function(){
    var rows=Object.keys(records).map(function(id){return records[id];});
    var pending=rows.filter(function(row){
      if(!known[row._id]||known[row._id].text!==piCloudText(row))return true;
      if(dirty[row._id])ack[row._id]=dirty[row._id];
      return false;
    }).map(function(row){return {record_id:row._id,revision:(known[row._id]||{}).revision||0,payload:row};});
    var settings=known['@settings']||{};
    if(settings.text!==piCloudText(prefs))
      pending.push({record_id:'@settings',revision:settings.revision||0,payload:{stamp:settingsStamp,prefs:prefs}});
    // Persist imported state before uploading so an interrupted transfer can be repeated.
    var updates=rows.filter(function(row){return changed[row._id];});
    return piNativeAsync('libraryRemote',{expected:original,rows:updates}).then(function(){
      piApplyingCloudSettings=true;
      try{piApplyCloudSettings(prefs);}finally{piApplyingCloudSettings=false;}
      function push(){
        if(!pending.length)return null;
        var batch=pending.splice(0,60);
        return piCloudHTTP(config,'/rest/v1/rpc/pi_push','POST',{p_profile:piProfile,p_rows:batch},token)
          .then(function(results){
            if(!Array.isArray(results)||results.length!==batch.length)throw new Error('Unexpected cloud acknowledgement.');
            results.forEach(function(result,index){
              if(result.conflict){needsRetry=true;return;}
              var sent=batch[index];
              uploaded++;
              if(dirty[sent.record_id])ack[sent.record_id]=dirty[sent.record_id];
              if(result.record_id!==sent.record_id||!Number.isSafeInteger(result.revision))throw new Error('Invalid cloud acknowledgement.');
              known[sent.record_id]=sent.record_id==='@settings'?
                {revision:result.revision,text:piCloudText(sent.payload.prefs),stamp:sent.payload.stamp}:
                {revision:result.revision,text:piCloudText(sent.payload)};
            });
            return push();
          });
      }
      return Promise.resolve(push()).then(function(){
        piCloudLastDownload=new Date().toLocaleString();
        if(uploaded)piCloudLastUpload=new Date().toLocaleString();
        localStorage.setItem(key,JSON.stringify({cursor:cursor,known:known,uploaded:uploaded,received:received,
          lastUpload:piCloudLastUpload||saved.lastUpload,lastDownload:piCloudLastDownload,
          last:needsRetry?saved.last:new Date().toISOString()}));
        return piNativeAsync('pendingAck',ack);
      }).then(function(){
        if(!liteNativeIsolating())piReload();
        if(needsRetry)piCloudSchedule();
        return needsRetry?'Concurrent change detected. Retry to merge it.':
          'Sync complete · '+uploaded+' uploaded · '+received+' downloaded.';
      });
    });
  });
}
function piRunSync(){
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
 }
piButton(piCloudCard,'Sync Now',piRunSync);
var piSavedPref=putPref;
putPref=function(key,value){
  piSavedPref(key,value);
  if(/^(pixaDiscoveryV1|piLanguages|piGenres|piDismissed|preferredProvider|posterMode|homeLayout|hideCompleted|shelfOrder|hiddenShelves)$/.test(key))
    piCloudSchedule();
};
piCloudReadStatus().then(function(){piCloudSchedule(true);});
