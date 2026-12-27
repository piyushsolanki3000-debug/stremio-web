// Shared native catalogue policy. No access to personal storage or network.
var pixaDiscovery = (function(){
  function codes(text, pattern) {
    return String(text || '').split(/\s*,\s*/).filter(function(code, index, all){
      return pattern.test(code) && all.indexOf(code)===index;
    }).slice(0,20);
  }
  function eligible(language, languages, unknown) {
    if(!/^[a-z]{2}$/.test(language||''))return unknown===true;
    return languages.indexOf(language)>=0;
  }
  function signal(row, language, policy) {
    if(!eligible(language,policy.languages,policy.unknown)||policy.excluded[row._id])return 0;
    var progress=row.state||{};
    function after(date){return !policy.baseline||String(date||'')>policy.baseline;}
    var vote=after(row.piPreferenceAt||row.piLikedAt);
    if(vote&&row.piPreference==='disliked')return -18;
    var watched=row.piWatched===true||(row.piWatched!==false&&progress.timesWatched>0);
    var recordedEpisode=(row.piHistory||[]).some(function(event){return after(event.at);});
    return (policy.useLikes!==false&&vote&&(row.piLiked||row.piPreference==='liked')?40:0)+
      (policy.useHistory!==false&&((watched&&after(row.piWatchedAt||progress.lastWatched))||recordedEpisode)?30:0)+
      (policy.useProgress!==false&&progress.timeOffset>=120000&&after(row.piProgressAt)?15:0)+
      (policy.useLibrary!==false&&!row.removed&&!row.temp&&after(row.piMembershipAt||row._ctime)?10:0);
  }
  function query(kind, region, id, network, sort, genre, page){
    if(!/^(movie|tv)$/.test(kind)||!/^[A-Z]{2}$/.test(region)||!/^\d+$/.test(String(id)))return '';
    if(network&&kind!=='tv')return '';
    return 'discover/'+kind+'?include_adult=false&sort_by='+encodeURIComponent(sort||'popularity.desc')+
      (network?'&with_networks='+id:'&watch_region='+region+'&with_watch_providers='+id+'&with_watch_monetization_types=flatrate')+
      (genre&&/^\d+$/.test(genre)?'&with_genres='+genre:'')+'&page='+Math.max(1,Number(page)||1);
  }
  function englishAudio(language){return /^(?:en|eng|english)(?:[-_][a-z0-9]+)*$/i.test(String(language||'').trim());}
  function included(availability, region, id){
    var results=availability&&availability.results;
    var offers=results&&results[region]&&results[region].flatrate;
    return Array.isArray(offers)&&offers.some(function(offer){return offer&&String(offer.provider_id)===String(id);});
  }
  function mergeSettings(a,b){
    var combined=Object.create(null);
    [a,b].forEach(function(record){
      Object.keys(record||{}).forEach(function(key){
        var entry=record[key];
        if(!entry||typeof entry.at!=='string'||isNaN(Date.parse(entry.at)))return;
        var previous=combined[key];
        if(!previous||entry.at>previous.at||
           (entry.at===previous.at&&JSON.stringify(entry.value)>JSON.stringify(previous.value)))combined[key]=entry;
      });
    });
    return combined;
  }
  return {codes:codes,eligible:eligible,signal:signal,query:query,included:included,englishAudio:englishAudio,mergeSettings:mergeSettings};
})();
if(typeof module==='object'&&module.exports)module.exports=pixaDiscovery;
