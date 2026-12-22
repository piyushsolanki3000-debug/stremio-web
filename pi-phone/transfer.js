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
function piImportConfiguration(payload){
  if(!payload||payload.version!==1||!Array.isArray(payload.addons)||payload.addons.length>100||
    payload.addons.some(function(row){return !row||!piValidAddon(row.url)||!row.manifest||typeof row.manifest.id!=='string';}))
    throw new Error('Invalid device configuration.');
  var cloud=payload.cloud||{}, config=cloud.key&&piCloudConfig(cloud.origin,cloud.key);
  if(cloud.key&&!config)throw new Error('Invalid project configuration.');
  var tmdb=payload.tmdb||'', subtitleKey=(payload.subtitles||{}).key||'';
  if((tmdb&&!/^[a-f0-9]{32}$/i.test(tmdb))||typeof subtitleKey!=='string'||subtitleKey.length>1500)
    throw new Error('Invalid service configuration.');
  return Promise.all(['syncGet','addonsGet','subtitleGet','tmdbGet'].map(function(action){return piNativeAsync(action,null);}))
    .then(function(existing){
      if(existing[0].owner||existing[0].key||existing[1].length||existing[2].key||existing[3].key||tmdbKey())
        throw new Error('Import is available on a fresh device before manual service setup.');
      return piNativeAsync('addonsPut',payload.addons).then(function(){
        return piNativeAsync('subtitlePut',subtitleKey?{key:subtitleKey}:{});
      }).then(function(){return piNativeAsync('tmdbPut',tmdb?{key:tmdb}:{});})
        .then(function(){return piNativeAsync('syncPut',config?{origin:config.origin,key:config.key,owner:cloud.owner,email:cloud.email}:{});})
        .catch(function(){
          return Promise.all([piNativeAsync('addonsPut',existing[1]),piNativeAsync('subtitlePut',existing[2]),
            piNativeAsync('tmdbPut',existing[3]),piNativeAsync('syncPut',existing[0])].map(function(write){return write.then(function(){return true;},function(){return false;});})).then(function(results){
              throw new Error(results.some(function(row){return !row;})?
                'Secure storage failed during import. Review the saved services in Settings before retrying.':
                'Could not save the configuration. The previous settings were restored.');
            });
        });
    }).then(function(){
      piAddons=payload.addons;piApplyAddons();
      if(window.piPhoneSetTMDB)window.piPhoneSetTMDB(tmdb);
      piApplyCloudSettings(payload.preferences);
      if(/^[a-z]{2,3}(,[a-z]{2,3}){0,4}$/.test(payload.subtitleLanguages||'')){
        putPref('piSubtitleLanguages',payload.subtitleLanguages);piSubtitleLanguages.value=payload.subtitleLanguages;
      }
      var auto=payload.autoSubtitles==='off'?'off':'on';
      putPref('piAutoSubtitles',auto);piAutoSubtitle.checked=auto==='on';
      if(config){
        piCloudURL.value=config.origin;piCloudKey.value=config.key;piCloudEmail.value=cloud.email||'';
        return 'Configuration imported. Open Cloud Synchronisation and sign in to restore your profile.';
      }
      return 'Configuration imported. Use Add-ons Manager and Subtitles to test connections.';
    });
}
piButton(piTransferPanel,'Import Existing Device Configuration',function(){piTransferFile.value='';piTransferFile.click();});
piTransferFile.onchange=function(){
  var file=piTransferFile.files[0];
  if(!file)return;
  piTransferRun(function(password){
    if(file.size>1572864)throw new Error('Transfer file is too large.');
    return new Promise(function(resolve,reject){
      var reader=new FileReader();
      reader.onerror=function(){reject(new Error('Could not read the configuration file.'));};
      reader.onload=function(){try{resolve(JSON.parse(reader.result));}catch(error){reject(new Error('Invalid transfer file.'));}};
      reader.readAsText(file);
    }).then(function(data){return piNativeAsync('transferDecrypt',{password:password,payload:data});})
      .then(piImportConfiguration);
  });
};
piButton(piTransferPanel,'Open Cloud Synchronisation',function(){settingsPage(settingsCards.indexOf(piCloudCard));piCloudReadStatus();});
piButton(piTransferPanel,'Manual Setup',function(){settingsPage(-1);});
