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

function piPhoneRatings(parent,meta,media){
  var ratings=node('p','',parent);
  ratings.className='desktopRatings';
  function score(value){
    var rating=Number(value);
    return isFinite(rating)&&rating>0&&rating<=10?rating:0;
  }
  var imdb=score(meta.imdbRating),tmdbRating=score(meta.tmdbRating);
  function render(){
    ratings.textContent=[imdb?'IMDb '+imdb.toFixed(1)+'/10':'',
      tmdbRating?'TMDB '+tmdbRating.toFixed(1)+'/10':''].filter(Boolean).join(' · ');
    ratings.hidden=!ratings.textContent;
  }
  render();
  if(!tmdbRating&&tmdbKey())tmdbFind(media,function(error,title){
    if(error||!title||!(title.vote_count>0)||!ratings.isConnected)return;
    tmdbRating=score(title.vote_average);
    render();
  });
}

// Library shares the Home resume presentation without its contextual menu.
function piPhoneResumeCard(rail,media){
  var card=node('div','',rail);card.className='resumeTile';
  var cover=node('div','',card);cover.className='resumeCover';
  var image=node('img','',cover);image.alt='';
  stableResumeArtwork(media,image,function(url){image.src=url;});
  node('div','',cover).className='resumeShade';
  var track=node('div','',cover);track.className='resumeTrack';
  var state=media.state;
  node('div','',track).style.width=(state.duration?Math.min(100,Math.max(0,100*state.timeOffset/state.duration)):0)+'%';
  var play=node('button','',cover);play.className='resumePlay';
  play.setAttribute('aria-label','Continue playing '+media.name);
  node('span','',play).className='resumeTriangle';
  play.onclick=function(){detail(Object.assign({},media));};
  image.onclick=play.onclick;
  node('strong',media.name,card);
  node('small',liteContinueLabel(media),card);
}
