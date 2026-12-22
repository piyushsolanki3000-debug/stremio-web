var piTransferPanel=piSettingsCard('Device Configuration Transfer');
var piTransferStatus=node('p','Use a unique password of at least 12 characters. Share it separately from the file.',piTransferPanel);
var piTransferPassword=node('input','',node('label','Transfer password',piTransferPanel));
piTransferPassword.type='password';piTransferPassword.autocomplete='off';piTransferPassword.maxLength=256;
var piTransferFile=node('input','',piTransferPanel);
piTransferFile.type='file';piTransferFile.accept='.json,application/json';piTransferFile.hidden=true;
var piTransferBusy=false;
function piTransferRun(work){
  if(piTransferBusy)return;
  var password=piTransferPassword.value;
  piTransferPassword.value='';
  if(password.length<12){piTransferStatus.textContent='Enter a transfer password of at least 12 characters.';return;}
  piTransferBusy=true;
  piTransferStatus.textContent='Working…';
  Promise.resolve().then(function(){return work(password);}).then(function(message){
    piTransferStatus.textContent=message;piTransferBusy=false;
  },function(error){piTransferStatus.textContent=error.message;piTransferBusy=false;});
}
piButton(piTransferPanel,'Export Encrypted Configuration',function(){
  piTransferRun(function(password){
    return Promise.all(['syncGet','addonsGet','subtitleGet'].map(function(action){return piNativeAsync(action,null);}))
      .then(function(parts){
        var cloud=parts[0], subtitles=parts[2];
        return piNativeAsync('transferEncrypt',{password:password,payload:{version:1,
          cloud:{origin:cloud.origin,key:cloud.key,owner:cloud.owner,email:cloud.email},
          addons:parts[1],subtitles:{key:subtitles.key},tmdb:tmdbKey(),
          preferences:piCloudSettings(),subtitleLanguages:pref('piSubtitleLanguages','en'),
          autoSubtitles:pref('piAutoSubtitles','on')}});
      }).then(function(file){
        nativeSend('piExport',{json:JSON.stringify(file),transfer:true});
        return 'Save the encrypted file to Files or AirDrop it to your iPhone.';
      });
  });
});
function piTransferPlan(payload,existing,replace){
  if(!payload||payload.version!==1)throw new Error('Unsupported configuration format.');
  var incoming=payload.addons===undefined?[]:payload.addons;
  if(!Array.isArray(incoming)||incoming.length>100||incoming.some(function(row){
    return !row||typeof row.url!=='string'||!piValidAddon(row.url)||!row.manifest||
      typeof row.manifest.id!=='string'||!row.manifest.id||!Array.isArray(row.manifest.resources)||
      (row.name!==undefined&&typeof row.name!=='string')||
      (row.enabled!==undefined&&typeof row.enabled!=='boolean');
  }))throw new Error('The file contains an incompatible add-on configuration.');
  var cloud=payload.cloud||{};
  if(typeof cloud!=='object'||Array.isArray(cloud)||(cloud.key!==undefined&&typeof cloud.key!=='string'))
    throw new Error('Invalid project configuration.');
  var config=cloud.key&&piCloudConfig(cloud.origin,cloud.key);
  if((cloud.key&&!config)||(cloud.owner!==undefined&&typeof cloud.owner!=='string')||
    (cloud.email!==undefined&&typeof cloud.email!=='string'))throw new Error('Invalid project configuration.');
  var tmdb=payload.tmdb||'', subtitleKey=(payload.subtitles||{}).key||'';
  if(typeof tmdb!=='string'||(tmdb&&!/^[a-f0-9]{32}$/i.test(tmdb))||
    typeof subtitleKey!=='string'||subtitleKey.length>1500)throw new Error('Invalid service configuration.');
  var prefs={}, shared=payload.preferences||{};
  ['preferredProvider','posterMode','homeLayout','hideCompleted','shelfOrder','hiddenShelves','piLanguages','piGenres','piDismissed'].forEach(function(key){
    if(Object.prototype.hasOwnProperty.call(shared,key))prefs[key]=shared[key];
  });
  if(['preferredProvider','posterMode','homeLayout','piLanguages','piGenres'].some(function(key){
    return prefs[key]!==undefined&&typeof prefs[key]!=='string';
  })||['shelfOrder','hiddenShelves'].some(function(key){
    return prefs[key]!==undefined&&(!Array.isArray(prefs[key])||prefs[key].some(function(value){return typeof value!=='string';}));
  })||(prefs.hideCompleted!==undefined&&typeof prefs.hideCompleted!=='string'&&typeof prefs.hideCompleted!=='boolean')||
    (prefs.piDismissed!==undefined&&(!prefs.piDismissed||typeof prefs.piDismissed!=='object'||Array.isArray(prefs.piDismissed))))
    throw new Error('Invalid shared preferences.');
  if(payload.subtitleLanguages!==undefined&& !/^[a-z]{2,3}(,[a-z]{2,3}){0,4}$/.test(payload.subtitleLanguages))
    throw new Error('Invalid subtitle languages.');
  if(payload.autoSubtitles!==undefined&&payload.autoSubtitles!=='on'&&payload.autoSubtitles!=='off')
    throw new Error('Invalid automatic subtitle setting.');
  if(payload.subtitleLanguages)prefs.piSubtitleLanguages=payload.subtitleLanguages;
  if(payload.autoSubtitles)prefs.piAutoSubtitles=payload.autoSubtitles;
  if(!incoming.length&&!config&&!tmdb&&!subtitleKey&&!Object.keys(prefs).length)
    throw new Error('No supported configuration was found. Re-export configuration from the iPad.');
  var rows=existing.addons.slice(), changes={}, conflicts=0, stats={torrentio:[],torbox:[],other:[]};
  incoming.forEach(function(entry){
    var found=rows.findIndex(function(row){return row.url===entry.url;});
    var id=entry.manifest.id;
    if(found<0)found=rows.findIndex(function(row){return row.manifest.id===id;});
    var text=[id,entry.name,entry.url].join(' ').toLowerCase();
    var labels=[];
    if(text.indexOf('torrentio')>=0)labels.push('torrentio');
    if(text.indexOf('torbox')>=0)labels.push('torbox');
    if(!labels.length)labels.push('other');
    var outcome='Imported';
    if(found===-1){
      rows.push(entry);
    }else if(rows[found].url!==entry.url){
      conflicts++;
      if(replace)rows[found]=entry;
      else outcome='Already configured';
    }else outcome='Already configured';
    labels.forEach(function(label){stats[label].push(outcome);});
  });
  if(rows.length>100)throw new Error('The merged list exceeds 100 add-ons.');
  function stage(key,value){
    if(JSON.stringify(existing[key])!==JSON.stringify(value))changes[key]={old:existing[key],next:value};
  }
  stage('addons',rows);
  function service(key,secret){
    if(!secret)return 'Not included';
    var current=existing[key].key;
    if(current===secret)return 'Already configured';
    if(current){conflicts++;if(!replace)return 'Already configured';}
    stage(key,{key:secret});
    return 'Imported';
  }
  var tmdbStatus=service('tmdb',tmdb), subtitleStatus=service('subtitle',subtitleKey);
  var cloudStatus='Not included', cloudConflict=false;
  if(Object.keys(existing.sync).length){
    cloudStatus='Existing connection preserved';
    cloudConflict=!!(config&&(config.origin!==existing.sync.origin||
      (cloud.owner&&existing.sync.owner&&cloud.owner!==existing.sync.owner)||
      (cloud.email&&existing.sync.email&&cloud.email.toLowerCase()!==existing.sync.email.toLowerCase())));
  }else if(config){
    var newCloud={origin:config.origin,key:config.key};
    if(cloud.owner)newCloud.owner=cloud.owner;
    if(cloud.email)newCloud.email=cloud.email;
    stage('sync',newCloud);
    cloudStatus='Imported · sign in required';
  }
  return {changes:changes,prefs:prefs,rows:rows,stats:stats,conflicts:conflicts,cloudConflict:cloudConflict,
    cloudStatus:cloudStatus,tmdbStatus:tmdbStatus,subtitleStatus:subtitleStatus,existing:existing};
}

function piTransferRead(payload){
  return Promise.all(['syncGet','addonsGet','subtitleGet','tmdbGet'].map(function(action){return piNativeAsync(action,null);}))
    .then(function(parts){
      var existing={sync:parts[0],addons:parts[1],subtitle:parts[2],tmdb:parts[3]};
      piTransferPlan(payload,existing,false);
      return existing;
    });
}
function piTransferApply(plan,importPreferences){
  return piNativeAsync('transferApply',plan.changes).then(function(saved){
    if(Object.keys(saved).length!==Object.keys(plan.changes).length)throw new Error('Could not verify saved configuration.');
    piAddons=saved.addons||plan.existing.addons;
    piApplyAddons();piAddonCard.piRender();
    if(saved.tmdb)window.piPhoneSetTMDB(saved.tmdb.key);
    if(saved.subtitle){
      piSubSearchCache=Object.create(null);piSubTextCache=Object.create(null);piSubtitleQuota=null;
      piSubtitleMessage.textContent='API key saved. Sign in again if your account requires authentication.';
    }
    if(saved.sync){piCloudURL.value=saved.sync.origin;piCloudKey.value=saved.sync.key;piCloudEmail.value=saved.sync.email||'';}
    piCloudReadStatus();
    var preferences='Skipped';
    if(importPreferences&&Object.keys(plan.prefs).length){
      try{
        var keys=Object.keys(plan.prefs);
        keys.forEach(function(key){putPref(key,plan.prefs[key]);});
        preferences=keys.every(function(key){return piCloudText(pref(key,null))===piCloudText(plan.prefs[key]);})?'Imported':'Could not verify all settings';
        piSubtitleLanguages.value=pref('piSubtitleLanguages','en');piAutoSubtitle.checked=pref('piAutoSubtitles','on')!=='off';
      }catch(error){preferences='Could not save all settings';}
    }
    function status(key){
      var rows=plan.stats[key];
      return rows.indexOf('Imported')>=0?'Imported':rows.length?'Already configured':'Not included';
    }
    var other=plan.stats.other, count=other.filter(function(item){return item==='Imported';}).length;
    return 'Supabase: '+plan.cloudStatus+'\nTorrentio: '+status('torrentio')+'\nTorBox: '+status('torbox')+
      '\nOther add-ons: '+other.length+' discovered, '+count+' imported, '+(other.length-count)+' skipped'+
      '\nTMDB: '+plan.tmdbStatus+'\nOpenSubtitles: '+plan.subtitleStatus+
      (saved.subtitle?' · Reauthentication required for account features':'')+
      '\nApplication preferences: '+preferences+'\nService configuration saved and verified.';
  });
}
var piTransferPreview=node('div','',piTransferPanel);piTransferPreview.hidden=true;
function piShowTransfer(payload,existing){
  var plan=piTransferPlan(payload,existing,false);
  piTransferPreview.textContent='';piTransferPreview.hidden=false;
  node('h4','Review configuration',piTransferPreview);
  node('p','Add-ons: '+(payload.addons||[]).length+' · TMDB: '+(payload.tmdb?'Included':'Not included')+
    ' · OpenSubtitles: '+(payload.subtitles&&payload.subtitles.key?'Included':'Not included')+
    ' · Application preferences: '+Object.keys(plan.prefs).length,piTransferPreview);
  node('p','Supabase: '+plan.cloudStatus,piTransferPreview);
  if(plan.cloudConflict)node('p','The file references a different cloud project or account. Applying this import keeps your existing connection.',piTransferPreview);
  var replace=node('input','',node('label','Replace conflicting add-ons and service keys',piTransferPreview));replace.type='checkbox';
  replace.disabled=!plan.conflicts;
  var prefs=node('input','',node('label','Import shared application and subtitle preferences',piTransferPreview));prefs.type='checkbox';
  prefs.checked=Object.keys(plan.prefs).length>0;
  function close(){piTransferPreview.hidden=true;piTransferPreview.textContent='';}
  piButton(piTransferPreview,'Cancel',close);
  piButton(piTransferPreview,plan.cloudConflict?'Apply and Keep Existing Cloud':'Apply Configuration',function(){
    if(piTransferBusy)return;
    close();piTransferBusy=true;
    piTransferStatus.textContent='Saving configuration…';
    Promise.resolve().then(function(){return piTransferApply(piTransferPlan(payload,existing,replace.checked),prefs.checked);})
      .then(function(message){piTransferStatus.textContent=message;},function(error){
        piTransferStatus.textContent='Import failed: '+error.message;
      }).then(function(){piTransferBusy=false;});
  });
}
piTransferStatus.style.whiteSpace='pre-line';
node('p','Import configuration from another Stremio Lite PI device. Existing personal data and cloud connections will be preserved.',piTransferPanel);
piButton(piTransferPanel,'Import Existing Device Configuration',function(){
  if(piTransferBusy)return;
  piTransferPreview.hidden=true;piTransferPreview.textContent='';
  if(piTransferPassword.value.length<12){piTransferStatus.textContent='Enter the password used on the iPad, then select the transfer file.';piTransferPassword.focus();return;}
  piTransferFile.value='';piTransferFile.click();
});
piTransferFile.onchange=function(){
  var file=piTransferFile.files[0];
  if(!file)return;
  piTransferRun(function(password){
    if(file.size>1572864)throw new Error('Transfer file is too large.');
    return new Promise(function(resolve,reject){
      var reader=new FileReader();
      reader.onerror=function(){reject(new Error('Could not read the selected file. Save it in Files and try again.'));};
      reader.onload=function(){try{resolve(JSON.parse(reader.result));}catch(error){reject(new Error('Invalid JSON. Choose the encrypted configuration file.'));}};
      reader.readAsText(file);
    }).then(function(data){
      if(!data||data.format!=='stremio-lite-pi-transfer'||typeof data.data!=='string')
        throw new Error('Unsupported transfer format. Choose Export Encrypted Configuration on the iPad.');
      var bytes;
      try{bytes=atob(data.data);}catch(error){throw new Error('The encrypted file is corrupted.');}
      if(bytes.length<81)throw new Error('The encrypted file is incomplete.');
      if(bytes.charCodeAt(0)!==1)throw new Error('Unsupported encrypted transfer version.');
      return piNativeAsync('transferDecrypt',{password:password,payload:data}).catch(function(){
        throw new Error('The password was incorrect or the file was damaged. Check the password and try the original file.');
      });
    }).then(function(payload){
      return piTransferRead(payload).then(function(existing){piShowTransfer(payload,existing);return 'File opened. Review the configuration before applying it.';});
    });
  });
};
piButton(piTransferPanel,'Open Cloud Synchronisation',function(){settingsPage(settingsCards.indexOf(piCloudCard));piCloudReadStatus();});
piButton(piTransferPanel,'Manual Setup',function(){settingsPage(-1);});
