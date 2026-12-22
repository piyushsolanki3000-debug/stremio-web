document.documentElement.classList.add('piPhone');
document.body.appendChild(el('liteMainNav'));
var piPhoneBrand=el('brandHome');
piPhoneBrand.lastChild.textContent=' Stremio Lite PI';
piPhoneBrand.setAttribute('aria-label','Stremio Lite PI Home');
window.piPhoneSetTMDB=function(key){piPhoneTMDB=key||'';configState();};
piNativeAsync('tmdbGet',null).then(function(settings){
  if(settings.key){piPhoneSetTMDB(settings.key);if(!el('homePanel').hidden)el('homeNav').click();}
}).catch(function(){});
var piPhoneQuality=node('select','',node('label','Preferred automatic quality',piSettingsCard('iPhone Playback Quality')));
[['1080p','1080p (balanced)'],['720p','720p'],['2160p','4K where compatible']].forEach(function(row){
  node('option',row[1],piPhoneQuality).value=row[0];
});
piPhoneQuality.value=pref('piPhoneQuality','1080p');
piPhoneQuality.onchange=function(){putPref('piPhoneQuality',piPhoneQuality.value);};
function piPhoneOpenTransfer(){
  show('settings');
  settingsPage(settingsCards.indexOf(piTransferPanel));
}
if(!pref('piPhoneSetupShown',false)){
  window.addEventListener('load',function(){
    var setup=node('aside','',document.body);
    setup.className='piPhoneSetup';
    node('strong','Set up Stremio Lite PI',setup);
    piButton(setup,'Import Existing Device Configuration',function(){
      setup.remove();putPref('piPhoneSetupShown',true);piPhoneOpenTransfer();
    });
    piButton(setup,'Manual Setup or Continue Locally',function(){
      setup.remove();putPref('piPhoneSetupShown',true);show('settings');settingsPage(-1);
    });
  },{once:true});
}
function piPhoneQualityMatch(quality){
  return String(quality).toLowerCase().replace(/^4k$/,'2160p')===pref('piPhoneQuality','1080p');
}
piButton(settingsMenu,'Downloads',function(){el('nativeDownloadsNav').click();});
window.piPhoneForeground=function(){piCloudSchedule();};
