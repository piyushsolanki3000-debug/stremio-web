// This script runs inside Lite's existing account and playback closure.
var nativeToken = 0;
var nativeOwner = '';
var nativeHandler = window.webkit.messageHandlers.stremioMedia;

function nativeSend(action, data) {
  var message = data || {};
  message.action = action;
  message.mkv = el('nativeMkv').checked;
  nativeHandler.postMessage(message);
}

var nativeSaverEnabled = nativePlaybackPreference('liteBatterySaver','off')==='on';
var nativeSaverRelaxed = false;
var nativeSaverRejected = false;
var nativeSourceRefresh, nativeSourceRetry;

function nativePlaybackPreference(key,fallback){
  try{return localStorage.getItem(key)||fallback}catch(error){return fallback}
}
function nativeBatterySource(st, info){
  var hints=st.behaviorHints||{};
  var labels=[st.name,st.title,st.description,hints.filename,st.videoCodec,hints.videoCodec].filter(Boolean).join(' ');
  var typeHints=[st.container,hints.container].filter(Boolean);
  var suffixes=[hints.filename, (st.url||'').split(/[?#]/)[0].split('/').pop()].filter(Boolean);
  var mp4=typeHints.some(function(value){return /^(?:video\/)?(?:mp4|m4v)$/i.test(value)})||
    suffixes.some(function(value){return /\.(?:mp4|m4v)$/i.test(value)});
  var conflicting=typeHints.some(function(value){return !/^(?:video\/)?(?:mp4|m4v)$/i.test(value)})||
    suffixes.some(function(value){return /\.(?:mkv|webm|m3u8|mov|avi)$/i.test(value)})||
    /\b(?:mkv|matroska|webm|m3u8)\b/i.test(labels);
  var avc=/\b(?:h[. _-]?264|x264|avc1|avc)\b/i.test(labels);
  var incompatible=/\b(?:hevc|h[. _-]?265|x265|hvc1|hev1|av1|av01|vp[89]|hdr\w*|hlg|pq|dolby[. _-]?vision|dovi|hi10p|main[. _-]?10|yuv\d+p(?:10|12)(?:le|be)|(?:10|12)[. _-]?bit|2160p?|4k)\b/i.test(labels);
  var audio=[st.audioCodec,hints.audioCodec].filter(Boolean).join(' ');
  var unsupportedAudio=/\b(?:dts(?:-hd)?|dca|true[. _-]?hd)\b/i.test(audio)&&!/\b(?:aac|mp4a)\b/i.test(audio);
  return info.format==='mp4'&&mp4&&!conflicting&&avc&&!incompatible&&!unsupportedAudio&&!info.unsupported&&
    (info.height===1080||info.height===720)&&!st.requiresVLC&&!hints.requiresVLC&&
    !st.requiresTranscoding&&!hints.requiresTranscoding&&!st.requiresEmbeddedSubtitles&&!hints.requiresEmbeddedSubtitles;
}
function nativeSaverNotice(parent){
  node('p','No battery-efficient MP4 sources available.',parent);
  node('button','Search again',parent).onclick=function(){if(nativeSourceRetry)nativeSourceRetry()};
  node('button','Turn off Battery Saver',parent).onclick=function(){nativeSetBatterySaver(false)};
}
function nativeSetBatterySaver(enabled){
  enabled=!!enabled;
  if(nativeSaverEnabled===enabled)return;
  nativeSaverRelaxed=nativeSaverEnabled&&!enabled;
  nativeSaverEnabled=enabled;
  if(el('nativeBatterySaver'))el('nativeBatterySaver').checked=enabled;
  try{localStorage.setItem('liteBatterySaver',enabled?'on':'off')}catch(error){}
  nativeUIKitConfigure();
  nativeUIKitPost({saverChanged:true,batterySaver:enabled,relaxed:nativeSaverRelaxed});
  if(nativeSourceRefresh)nativeSourceRefresh();
  if(!el('litePlayerPanel').hidden&&el('litePanelContent').getAttribute('data-mode')==='sources'){
    liteShowSources();
    if(nativeUIKitOnline)nativeUIKitMirrorMenu('sources');
  }
  if(!el('nativeDownloads').hidden)renderNativeDownloads();
}

function nativeSource(st) {
  var hints = st.behaviorHints || {};
  var path = (st.url || '').split(/[?#]/)[0];
  var label = [st.name, st.title, st.description, hints.filename, path].filter(Boolean).join(' ');
  try { label = decodeURIComponent(label); } catch (e) {}
  function formatFrom(text) {
    var match = /\b(mkv|matroska|mp4|m4v|m3u8|webm|avi|wmv|flv|mov|ts)\b/i.exec(text || '');
    return match ? match[1].toLowerCase() : '';
  }
  var ext = /\.([a-z0-9]+)$/i.exec(path);
  var format = formatFrom(ext && ext[1]) || formatFrom(st.container||hints.container) || formatFrom(hints.filename) ||
    formatFrom(label.replace(path, ''));
  if (format === 'matroska') format = 'mkv';
  if (format === 'm4v') format = 'mp4';
  if (format === 'm3u8') format = 'hls';
  var height = 0, matched;
  var dimensions = /\b\d{2,5}\s*[x×]\s*(\d{2,5})\b|\b(\d{2,5})[pi]\b|\b(1080|720|480|360|240|144)\b/gi;
  while ((matched = dimensions.exec(label))) height = Math.max(height, Number(matched[1] || matched[2] || matched[3]));
  if (/\b(?:4k|5k|6k|8k|uhd|qhd|2k|1440|2160|4320)\b/i.test(label)) height = Math.max(height, 1440);
  var unsupported = /\b(?:hevc|h[._ -]?265|x265|hvc1|hev1|av1|av01|vp[89]|vp09|hdr(?:10)?|dolby[._ -]?vision|dovi|hi10p|10[._ -]?bit|12[._ -]?bit)\b/i.test(label);
  return {format:format, height:height, unsupported:unsupported};
}

function nativeSourceRank(st, info, provider, index, playback) {
  var hints = st.behaviorHints || {};
  var label = [st.title, st.description].filter(Boolean).join(' ');
  var seedLabel = /(?:👤\s*([\d,]+)|([\d,]+)\s+seeders?\b)/i.exec(label);
  function count(value) {
    if (typeof value === 'string' && /^[\d,]+$/.test(value)) value = Number(value.replace(/,/g, ''));
    return typeof value === 'number' && isFinite(value) && value > 0 ? value : 0;
  }
  function popularity(value) {
    return Math.min(40, 10 * Math.log(1 + value) / Math.LN10);
  }
  var seeders = count(st.seeders) || count(hints.seeders) || count(seedLabel && (seedLabel[1] || seedLabel[2]));
  var downloads = count(st.downloads) || count(hints.downloads);
  var cached = st.cached === true || hints.cached === true;
  var avc = /\b(?:h[. _-]?264|x264|avc)\b/i.test([st.name,label,hints.filename].join(' '));
  var quality = info.height === 1080 ? 1000 : Math.min(info.height, 1079) / 10;
  var saverAudio=nativeSaverEnabled&&/\b(?:aac|mp4a)\b/i.test([label,st.audioCodec,hints.audioCodec].join(' '))?30:0;
  var preference = (pref('preferredProvider','') === provider ? 60 : 0) +
    (pref('lastGoodProvider','') === provider ? 25 : 0);
  if (playback) {
    // Preserve 1080p preference; prefer known AVC and Apple-compatible containers within a quality tier.
    if (avc && info.height === 1080) quality += 180;
    var needsEmbedded = st.requiresEmbeddedSubtitles === true || hints.requiresEmbeddedSubtitles === true;
    if (info.height === 1080 && avc && !info.unsupported && !needsEmbedded && info.format === 'mp4') quality += 95;
    else if (info.height === 1080 && !needsEmbedded && info.format === 'hls') quality += 65;
    if (needsEmbedded && info.format === 'mkv') quality += 105;
    var bitrate = count(hints.videoBitrate) || count(st.videoBitrate);
    // A known high bitrate adds a small network cost within the same quality tier.
    if (bitrate >= 10000000) quality -= Math.min(25,(bitrate-10000000)/1000000);
  }
  return quality + saverAudio + preference + (cached ? 110 : 0) + (avc ? 20 : 0) +
    popularity(seeders) + popularity(downloads) + 1 / (1 + index);
}

function ipadCompatibility(st) {
  var source = nativeSource(st);
  if (source.format === 'mkv' && !el('nativeMkv').checked) return 'MKV support is off';
  if (source.format && ['mkv', 'mp4', 'hls'].indexOf(source.format) < 0) return 'Unsupported container';
  if (source.height > 1080) return 'Above 1080p';
  if (source.unsupported) return 'Unsupported video codec or profile';
  return '';
}

function liteDisableEmbedded() {
  var state=playingRecord&&playingRecord.native;
  if(!state||state.embeddedSubtitle==null)return;
  state.embeddedSubtitle=null;
  nativeSend('control',{command:'selectEmbeddedSubtitle',token:state.token,track:-1});
  var select=el('liteEmbeddedSubtitleSelect');
  if(select)select.value='-1';
}

function liteAddEmbeddedSelector(panel,row) {
  var state=playingRecord&&playingRecord.native;
  if(!state||state.phase!=='ready')return;
  var line=row(panel,'Embedded track','liteEmbeddedSubtitleSelect');
  line.hidden=true;
  var select=node('select','',line);
  select.id='liteEmbeddedSubtitleSelect';
  select.onchange=function(){
    if(!playingRecord||playingRecord.native!==state)return;
    var track=Number(select.value);
    if(track<0){liteDisableEmbedded();return}
    el('subtitleSelect').value='';
    el('subtitleUrl').value='';
    fetchSubs('',true);
    liteAutoSyncStatus('Using timing from the video file.');
    state.embeddedSubtitle=track;
    nativeSend('control',{command:'selectEmbeddedSubtitle',token:state.token,track:track});
  };
  nativeControl('embeddedSubtitles');
}

window.liteNativeEmbeddedSubtitles=function(token,tracks){
  var state=playingRecord&&playingRecord.native;
  var select=el('liteEmbeddedSubtitleSelect');
  if(!state||state.token!==token||!select||!Array.isArray(tracks))return;
  select.textContent='';
  node('option','Off',select).value='-1';
  tracks.forEach(function(track){node('option',track.name,select).value=String(track.id)});
  select.value=state.embeddedSubtitle==null?'-1':String(state.embeddedSubtitle);
  select.parentNode.hidden=!tracks.length;
};

function liteRequestNativeAudioTracks(){
  var state=playingRecord&&playingRecord.native;
  if(!state||state.phase!=='ready'){
    liteRenderAudioTracks([],null,'Audio tracks will appear when playback is ready.');
    return;
  }
  nativeControl('audioTracks');
}
window.liteNativeAudioTracks=function(token,tracks){
  var state=playingRecord&&playingRecord.native;
  if(!state||state.token!==token||state.phase!=='ready'||!Array.isArray(tracks))return;
  liteRenderAudioTracks(tracks,function(track){
    if(!playingRecord||playingRecord.native!==state)return;
    liteStopAutoSync();
    nativeSend('control',{command:'selectAudioTrack',token:token,track:Number(track)});
  },'No selectable audio tracks were found.');
};

var nativeAudioSample;
var nativeAudioSerial = 0;

function sampleNativeSubtitleAudio(done) {
  var request = String(++nativeAudioSerial);
  var token = playingRecord && playingRecord.native && playingRecord.native.token;
  if (!token) { done(0,[]);return function(){}; }
  nativeAudioSample = {request:request, done:done};
  nativeSend('control',{command:'sampleAudio',token:token,request:request});
  return function() {
    if (!nativeAudioSample || nativeAudioSample.request!==request)return;
    nativeAudioSample=null;
    nativeSend('control',{command:'cancelAudioSample',token:token});
  };
}

window.liteNativeAudioSample = function(request,start,levels) {
  if (!nativeAudioSample||nativeAudioSample.request!==request)return;
  var done=nativeAudioSample.done;
  nativeAudioSample=null;
  done(start,levels);
};

function nativeControl(command, time) {
  if (command === 'seek' || command === 'pause') liteStopAutoSync();
  var state = playingRecord && playingRecord.native;
  if (state) nativeSend('control', {token:state.token, command:command, time:time || 0});
}

function closeNativePlayback() {
  liteStopAutoSync();
  if (playingRecord && playingRecord.native) {
    if(playingRecord.native.phase!=='closed'){
      nativeControl('close');
      playingRecord.native.phase = 'closed';
    }else if(nativeUIKitOnline) nativeSend('dismissPlayback',{token:playingRecord.native.token});
  }
  document.documentElement.classList.remove('nativePlayback');
}

// The Lite player owns the controls. Present native playback state through
// its video element so its gestures, seekbar and subtitle overlay stay in use.
function bindNativeVideo() {
  var prototype = HTMLMediaElement.prototype;
  var webPlay = v.play, webPause = v.pause;
  function state() { return playingRecord && playingRecord.native; }
  ['currentTime','duration','paused','readyState','seeking'].forEach(function(key) {
    var property = Object.getOwnPropertyDescriptor(prototype, key);
    var descriptor = {configurable:true, get:function() {
      var native = state();
      if (!native) return property.get.call(this);
      if (key === 'currentTime') return native.seekPending ? native.seekTarget : native.time;
      if (key === 'duration') return native.duration || NaN;
      if (key === 'seeking') return !!native.seekPending;
      if (key === 'paused') return native.paused || native.phase !== 'ready';
      return native.phase === 'ready' ? 4 : 0;
    }};
    if (key === 'currentTime') descriptor.set = function(time) {
      var native = state();
      if (!native) property.set.call(this, time);
      else if (native.phase === 'ready' && isFinite(time)) {
        native.seekTarget = Math.max(0,Math.min(native.duration||time,time));
        native.seekPending = true;
        native.seekSequence = (native.seekSequence||0)+1;
        liteStopAutoSync();
        nativeSend('control',{command:'seek',token:native.token,time:native.seekTarget,sequence:native.seekSequence});
        if(!liteScrubbing) {
          liteSetSeekPosition(Math.round(native.seekTarget/native.duration*1000));
          el('clock').textContent=Math.floor(native.seekTarget/60)+':'+('0'+Math.floor(native.seekTarget%60)).slice(-2);
        }
      }
    };
    Object.defineProperty(v,key,descriptor);
  });
  v.play = function() {
    var native = state();
    if (!native) return webPlay.call(v);
    if (native.phase !== 'ready') return Promise.resolve();
    native.paused = false;
    nativeControl('resume');
    v.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  };
  v.pause = function() {
    var native = state();
    if (!native) return webPause.call(v);
    if (native.paused || native.phase !== 'ready') return;
    native.paused = true;
    nativeControl('pause');
    v.dispatchEvent(new Event('pause'));
  };
}

function nativePlay(rec, info, title) {
  if(nativeSaverEnabled&&!rec.saverEligible){
    nativeSaverRejected=true;
    liteShowSources();
    if(nativeUIKitOnline)nativeUIKitMirrorMenu('sources');
    return;
  }
  document.documentElement.classList.add('nativePlayback');
  nativeUIKitPendingState=null;
  rec.nativeTitle=title;
  rec.saverAtStart=nativeSaverEnabled;
  rec.native = {token: String(++nativeToken), phase:'loading', time:0, duration:0, paused:false};
  var configuration=nativeUIKitConfiguration(rec,title);
  rec.native.configurationSignature=JSON.stringify(configuration);
  nativeSend('play', {token:rec.native.token, url:rec.url, title:title,
    format:info.format, offset:rec.target || 0,configuration:configuration,
    batterySaver:nativeSaverEnabled,saverEligible:!!rec.saverEligible,
    saverRejected:nativeSaverRejected,saverRelaxed:nativeSaverRelaxed});
  nativeSaverRejected=false;
  nativeSaverRelaxed=false;
}

function playbackTime() {
  return playingRecord && playingRecord.native ? playingRecord.native.time : v.currentTime;
}

function playbackDuration() {
  return playingRecord && playingRecord.native ? playingRecord.native.duration : v.duration;
}

function playbackMatches() {
  return playingRecord.native ? playingRecord.native.phase !== 'failed' :
    v.getAttribute('src') === playingRecord.url;
}

window.liteNativePlayback = function(token, event, time, duration, sequence, failure) {
  var rec = playingRecord, state = rec && rec.native;
  if (!state || token !== state.token) return;
  if (state.phase === 'closed' && event !== 'closed') return;
  var seekResult=event==='seeked'||event==='seekFailed';
  if(event==='progress'||seekResult){
    if(nativeUIKitOnline&&seekResult&&(sequence||0)>(state.seekSequence||0))state.seekSequence=sequence;
    if((sequence||0)!==(state.seekSequence||0)||(!seekResult&&state.seekPending))return;
    if(seekResult){
      if(nativeUIKitOnline)liteStopAutoSync();
      state.seekPending=false;
      if(event==='seekFailed')el('litePlayerStatus').textContent='Could not seek to that position.';
      else el('litePlayerStatus').textContent='';
    }
  }
  state.time = time;
  state.duration = duration;
  if (event === 'ready') {
    state.phase = 'ready';
    liteHideLoadingArt();
    rec.awaitResume = false;
    el('resumeTap').hidden = true;
    el('videoWrap').classList.remove('resumeLoading');
    el('litePlayerStatus').textContent = '';
    v.dispatchEvent(new Event('playing'));
    if(nativeUIKitOnline){nativeUIKitConfigure();nativeUIKitCaptions()}
    else {liteRefreshAudioPanel();v.ontimeupdate()}
    return;
  }
  if (event === 'failed') {
    state.phase = 'failed';
    document.documentElement.classList.remove('nativePlayback');
    if(rec.saverAtStart||nativeSaverEnabled)nativeSaverRejected=true;
    if (rec.offline) {
      nativeSend('dismissPlayback',{token:token});
      show('nativeDownloads');
      el('nativeDownloadStatus').textContent = failure || 'This download could not play.';
    } else if (!rec.automatic) {
      liteHideLoadingArt();
      el('litePlayerStatus').textContent = failure || 'Playback failed. Choose another source.';
      liteShowSources();
      if(nativeUIKitOnline)nativeUIKitMirrorMenu('sources');
    }
    return;
  }
  if (event === 'progress' || seekResult) {
    if(nativeUIKitOnline){liteUpdateSkip();if(cues.length){liteRunAutoSync(false);nativeUIKitCaptions()}}
    else v.ontimeupdate();
    if(seekResult){
      if(event==='seeked'){
        if(time<1&&rec.item&&rec.account===auth){
          try{localStorage.removeItem('liteProgress:'+rec.item+':'+rec.video)}catch(error){}
        }else saveLocal();
      }
      return;
    }
    var now = Date.now();
    if (time >= 15 && rec.provider && !rec.providerSaved && rec.account === auth) {
      rec.providerSaved = true;
      putPref('lastGoodProvider', rec.provider);
    }
    if (!rec.lastNativeSave || now - rec.lastNativeSave >= 15000) {
      rec.lastNativeSave = now;
      saveLocal();
    }
    if (el('autoSync').checked && now - (rec.lastCloudAttempt || rec.started) >= (rec.lastCloudAttempt ? 30000 : 5000)) {
      rec.lastCloudAttempt = now;
      syncProgress(true);
    }
    return;
  }
  saveLocal();
  state.phase = 'closed';
  if (event === 'ended' && rec.item && rec.account === auth) {
    try { localStorage.removeItem('liteProgress:' + rec.item + ':' + rec.video); } catch (e) {}
  }
  function done() {
    if (playingRecord !== rec) return;
    if (rec.offline) {
      if (event === 'ended' && rec.nextDownloaded  && (rec.skipToNext || el('autoNext').checked))
        playNativeDownload(rec.nextDownloaded);
      else {nativeSend('dismissPlayback',{token:token});show('nativeDownloads');nativeSend('list');}
      return;
    }
    if (event === 'ended' && el('autoNext').checked && nextVideos[rec.video])
      el('nextEpisode').click();
    else if (event === 'ended' && rec.titleMeta) litePostPlay(rec);
    else if(event==='ended')el('liteClose').click();
  }
  if ((event === 'ended' || (event === 'closed' && liteAtCredits(rec,time,duration))) && auth && rec.account === auth && rec.item && el('autoSync').checked) {
    finishCloud(rec, done);
    liteRefreshDetailPosition(rec,0);
  }
  else {
    if(!rec.completionQueued&&isFinite(time)){
      liteRefreshDetailPosition(rec,time);
      if(event==='closed'&&nativeUIKitOnline)nativeUIKitRememberResume(rec,time,duration);
    }
    if (el('autoSync').checked) syncProgress(true);
    done();
  }
};

window.liteNativeOffline = function(token, item) {
  var rec = playingRecord;
  if (!rec || !rec.native || rec.native.token !== token) return;
  rec.titleMeta = {name:item.title, poster:item.poster || null};
  rec.provider = item.provider;
  if (!nativeOwner || item.owner !== nativeOwner) return;
  rec.item = item.item;
  rec.video = item.video;
  rec.mediaType = item.mediaType;
  nativeUIKitConfigure();
  rec.account = auth;
};

function nativeDownloadMetadata(m, meta, episode) {
  var genres = meta.genres || m.genres || '';
  return {
    name:meta.name || m.name || m.id,
    poster:meta.poster || m.poster || '',
    year:String(meta.releaseInfo || meta.year || m.year || ''),
    genres:Array.isArray(genres) ? genres.join(' · ') : String(genres),
    description:episode && episode.overview || meta.description || m.description || ''
  };
}

var nativeMetadataRequests = Object.create(null);
var nativeDownloadItems = [];
var nativeDownloadGroup = '';
var nativeDownloadKind = '';

function nativeDownloadKey(item) {
  return item.mediaType === 'series' && item.item ? 'series:' + item.item : 'file:' + item.id;
}

function nativeDownloadName(item) {
  return item.name || (item.mediaType === 'series' ? item.title.split(' · ')[0] : item.title);
}

function nativeEpisodeNumbers(item) {
  var match = /:(\d+):(\d+)$/.exec(item.video || '') || /\bS(\d+)\s+E(\d+)\b/i.exec(item.title || '');
  return match ? [Number(match[1]),Number(match[2])] : [Infinity,Infinity];
}

function nativeDownloadArtwork(item, parent) {
  if (item.artwork) {
    var image = node('img','',parent);
    image.alt = nativeDownloadName(item);
    image.src = item.artwork;
  } else node('span',nativeDownloadName(item),parent).className='nativeDownloadPlaceholder';
}

function nativeNextDownloaded(item) {
  if (item.mediaType !== 'series' || !item.item) return null;
  var numbers = nativeEpisodeNumbers(item);
  if (!isFinite(numbers[0])) return null;
  return nativeDownloadItems.filter(function(candidate) {
    if (candidate.item !== item.item || candidate.state !== 'complete' ||
        (candidate.format === 'mkv' && !el('nativeMkv').checked)) return false;
    var next = nativeEpisodeNumbers(candidate);
    return next[0] === numbers[0] && next[1] === numbers[1]+1;
  })[0] || null;
}

function playNativeDownload(item) {
  saveLocal();
  el('nativeDownloadStatus').textContent = '';
  var token = String(++nativeToken);
  playingRecord = {offline:true, started:Date.now(), awaitResume:true,
    segments:litePlaybackSegments(item.segments), nextDownloaded:nativeNextDownloaded(item),
    finishOffline:function(){nativeControl('finish');},
    native:{token:token, phase:'loading', time:0, duration:0, paused:false}};
  show('player');
  el('nextEpisode').hidden = true;
  liteEnter({name:item.title,type:'movie'}, '');
  el('liteSources').hidden = true;
  liteShowLoadingArt(item);
  document.documentElement.classList.add('nativePlayback');
  playingRecord.nativeTitle=item.title;
  var configuration=nativeUIKitConfiguration(playingRecord,item.title,item);
  playingRecord.native.configurationSignature=JSON.stringify(configuration);
  nativeSend('play', {token:token,id:item.id,configuration:configuration});
}

function openNativeDownloads() {
  nativeMetadataRequests = Object.create(null);
  nativeDownloadGroup = '';
  show('nativeDownloads');
  renderNativeDownloads();
  nativeSend('list');
}

window.liteNativeDownloads = function(items) {
  nativeDownloadItems = items;
  if (!el('nativeDownloads').hidden) renderNativeDownloads();
};

function renderNativeDownloads() {
  var items = nativeDownloadItems;
  if (!el('nativeDownloads').hidden) items.forEach(function(item) {
    if (!item.name && item.item && !el('nativeDownloads').hidden && !nativeMetadataRequests[item.id]) {
      nativeMetadataRequests[item.id] = true;
      var media = {id:item.item,type:item.mediaType, name:item.title};
      getMeta(media,function(err,result) {
        if (err || !result || !result.meta) return;
        var meta = result.meta;
        var episode = (meta.videos || []).filter(function(video) { return video.id === item.video; })[0];
        var update = nativeDownloadMetadata(media,meta,episode);
        update.id = item.id;
        nativeSend('metadata',update);
      });
    }
  });
  var groups = Object.create(null);
  items.forEach(function(item) {
    var key = nativeDownloadKey(item);
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
  });
  var selected = groups[nativeDownloadGroup];
  if (!selected) nativeDownloadGroup = '';
  el('nativeDownloadToolbar').hidden = !!selected;
  el('nativeDownloadDetailHeader').hidden = !selected;
  el('nativeDownloadHeading').textContent = selected ? nativeDownloadName(selected[0]) : '';
  var root = el('nativeDownloadRows');
  root.textContent = '';
  if (!items.length) {
    node('p', 'No downloads yet.', root);
    return;
  }
  if (!selected) {
    var kind = nativeDownloadKind || (items.some(function(item){return item.mediaType!=='series'})?'movie':'series');
    el('nativeDownloadMovies').classList.toggle('selected',kind==='movie');
    el('nativeDownloadTV').classList.toggle('selected',kind==='series');
    var grid=node('div','',root);
    grid.className='nativeDownloadGrid';
    var query=el('nativeDownloadQuery').value.trim().toLowerCase();
    var keys=Object.keys(groups).filter(function(key) {
      var item=groups[key][0];
      return (item.mediaType==='series'?'series':'movie')===kind &&
        nativeDownloadName(item).toLowerCase().indexOf(query)>=0;
    });
    if (el('nativeDownloadSort').value==='name') keys.sort(function(a,b) {
      return nativeDownloadName(groups[a][0]).localeCompare(nativeDownloadName(groups[b][0]));
    });
    if (!keys.length) node('p','No matching downloads.',grid);
    keys.forEach(function(key) {
      var group=groups[key];
      var first=group.filter(function(item){return item.artwork})[0]||group[0];
      var tile=node('button','',grid);
      tile.className='tile nativeDownloadTile';
      nativeDownloadArtwork(first,tile);
      node('strong',nativeDownloadName(first),tile);
      if (first.mediaType==='series') {
        var ready=group.filter(function(item){return item.state==='complete'}).length;
        node('small',ready+' downloaded'+(ready<group.length?' · '+(group.length-ready)+' pending':''),tile);
      } else node('small',first.state==='complete'?'Ready offline':'View download',tile);
      tile.onclick=function(){nativeDownloadGroup=key;renderNativeDownloads();window.scrollTo(0,0)};
    });
    return;
  }
  selected.slice().sort(function(a,b) {
    var x=nativeEpisodeNumbers(a), y=nativeEpisodeNumbers(b);
    return x[0]-y[0] || x[1]-y[1];
  }).forEach(function(item) {
    var row = node('article', '', root);
    var artwork = node('div', '', row);
    artwork.className = 'nativeDownloadPoster';
    nativeDownloadArtwork(item,artwork);
    var details = node('div', '', row);
    details.className = 'nativeDownloadDetails';
    node('strong', item.title, details);
    var caption = [item.mediaType === 'series' ? 'Episode' : 'Movie',item.year,item.genres,
      item.format && item.format.toUpperCase()].filter(Boolean).join(' · ');
    node('p',caption,details).className = 'nativeDownloadMeta';
    if (item.description) node('p',item.description,details).className = 'nativeDownloadSynopsis';
    if (item.state === 'complete') {
      var timestamps = [];
      if (item.downloadedAt>0) timestamps.push('Downloaded '+new Date(item.downloadedAt*1000).toLocaleString());
      if (item.offset>0) {
        var time = Math.floor(item.offset);
        timestamps.push('Resume at '+Math.floor(time/60)+':'+('0'+time%60).slice(-2));
      }
      if (timestamps.length) node('p',timestamps.join(' · '),details).className='nativeDownloadTimestamp';
    }
    var labels = {queued:'Queued', downloading:'Downloading', pausing:'Pausing', paused:'Paused',
      failed:'Download failed', complete:'Ready offline'};
    var percent = item.total > 0 ? Math.min(100, Math.floor(100 * item.bytes / item.total)) : null;
    var amount = item.state === 'complete' ? '' :
      ' · ' + (percent === null ? (item.bytes / 1048576).toFixed(1) + ' MB' : percent + '%');
    node('p', labels[item.state] + amount + (item.error ? ' · ' + item.error : ''), details);
    if (item.state === 'downloading' || item.state === 'pausing') {
      var progress = node('progress', '', details);
      progress.setAttribute('aria-label', 'Download progress');
      progress.max = 100;
      if (percent !== null) progress.value = percent;
    }
    var controls = node('div', '', details);
    controls.className = 'nativeDownloadActions';
    function action(label, command) {
      return node('button', label, controls).onclick = function() {
        nativeSend(command, {id:item.id});
      };
    }
    if (item.state === 'complete') {
      var play = node('button', 'Play offline', controls);
      play.disabled = item.format === 'mkv' && !el('nativeMkv').checked;
      play.onclick = function() { playNativeDownload(item); };
      if (play.disabled) {
        node('button', 'Enable MKV support', controls).onclick = function() {
          el('nativeMkv').checked = true;
          el('nativeMkv').onchange();
        };
      }
      action('Delete', 'delete');
    } else {
      if (item.state === 'downloading') action('Pause', 'pause');
      if (item.state === 'paused' || item.state === 'failed') action('Resume', 'resume');
      action('Cancel', 'cancel');
    }
  });
}

el('nativeBatterySaver').checked=nativeSaverEnabled;
el('nativeBatterySaver').onchange=function(){nativeSetBatterySaver(this.checked)};
el('nativeMkv').checked = localStorage.getItem('liteNativeMkv') !== 'off';
el('nativeMkv').onchange = function() {
  localStorage.setItem('liteNativeMkv', this.checked ? 'on' : 'off');
  el('compat').onchange();
  nativeSend('list');
};
el('nativeDownloadsNav').onclick = el('nativeOfflineNav').onclick = openNativeDownloads;
el('nativeDownloadBack').onclick = function() {
  nativeDownloadGroup = '';
  renderNativeDownloads();
  window.scrollTo(0,0);
};
el('nativeDownloadMovies').onclick = function(){nativeDownloadKind='movie';renderNativeDownloads()};
el('nativeDownloadTV').onclick = function(){nativeDownloadKind='series';renderNativeDownloads()};
el('nativeDownloadQuery').oninput = el('nativeDownloadSort').onchange = renderNativeDownloads;
el('nativeDownloadSearchToggle').onclick = function() {
  var row=el('nativeDownloadSearchRow');
  row.hidden=!row.hidden;
  this.setAttribute('aria-expanded',String(!row.hidden));
  if(!row.hidden)el('nativeDownloadQuery').focus();
  else {el('nativeDownloadQuery').value='';renderNativeDownloads()}
};

function nativeDownloadSize(stream) {
  var hints = stream.behaviorHints || {};
  var bytes = stream.sizeBytes || hints.sizeBytes;
  if (typeof bytes === 'string' && /^\d+$/.test(bytes)) bytes = Number(bytes);
  if (typeof bytes === 'number' && isFinite(bytes) && bytes > 0) {
    var units = ['B', 'KB', 'MB', 'GB', 'TB'];
    var unit = 0;
    while (bytes >= 1000 && unit < units.length - 1) {
      bytes /= 1000;
      unit++;
    }
    return Number(bytes.toFixed(bytes < 10 ? 2 : 1)) + ' ' + units[unit];
  }
  var text = [stream.size, hints.size, stream.name, stream.title, stream.description].join(' ');
  var match = /\b(\d+(?:[.,]\d+)?)\s*(TiB|GiB|MiB|KiB|TB|GB|MB|KB|bytes)\b/i.exec(text);
  return match ? match[1] + ' ' + match[2] : 'Size unavailable';
}

function nativeDownloadSources(m, video, done) {
  var mediaType = m.type || type;
  var providers = addons.filter(function(a) { return supports(a, 'stream', mediaType, video); });
  var remaining = providers.length;
  var sources = [];
  var seen = Object.create(null);
  if (!remaining) { done(sources); return; }
  providers.forEach(function(a) {
    request(resourceUrl(a,'stream',mediaType,video), function(err, result) {
      if (!err && result && Array.isArray(result.streams)) result.streams.forEach(function(st, index) {
        if (!st || !/^https:\/\//i.test(st.url || '')) return;
        var info = nativeSource(st), problem = ipadCompatibility(st);
        if (info.format !== 'mp4' && info.format !== 'mkv') return;
        if (problem && (el('compat').checked || problem === 'MKV support is off')) return;
        if (seen[st.url]) return;
        seen[st.url] = true;
        sources.push({url:st.url, info:info, provider:a.name || 'Streaming source',
          score:nativeSourceRank(st,info,a.name || 'Streaming source',index),
          size:nativeDownloadSize(st),segments:liteRawPlaybackSegments(st,null,null)});
      });
      if (!--remaining) {
        sources.sort(function(a,b) { return b.score-a.score; });
        done(sources);
      }
    });
  });
}

function nativeDownloadTitle(m, meta, getEpisodes, trigger, episode) {
  var dialog = node('div', '', document.body);
  dialog.className = 'nativeDownloadDialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Download');
  var panel = node('div', '', dialog);
  var closeButton = node('button', 'Close', panel);
  var contents = node('div', '', panel);
  var alive = true;
  function close() {
    alive = false;
    dialog.parentNode.removeChild(dialog);
    trigger.focus();
  }
  closeButton.onclick = close;
  dialog.onclick = function(event) {
    if (event.target === dialog) close();
  };
  dialog.onkeydown = function(e) { if (e.key === 'Escape') close(); };
  closeButton.focus();

  function enqueue(episode, source) {
    var video = (meta.videos || []).filter(function(item) { return item.id === episode.id; })[0];
    var payload = nativeDownloadMetadata(m,meta,video);
    payload.url = source.url;
    payload.format = source.info.format;
    payload.title = payload.name + (episode.label ? ' · ' + episode.label : '');
    payload.item = m.id;
    payload.video = episode.id;
    payload.mediaType = m.type || type;
    payload.provider = source.provider;
    payload.segments = JSON.stringify(liteRawPlaybackSegments(null,video,null) || source.segments || {});
    payload.owner = nativeOwner;
    nativeSend('add',payload);
  }

  function chooseOne(episode) {
    contents.textContent = '';
    node('h2', episode.label || 'Select download source', contents);
    var status = node('p', 'Finding downloadable sources…', contents);
    nativeDownloadSources(m, episode.id, function(sources) {
      if (!alive) return;
      status.textContent = sources.length ? '' : 'No downloadable MP4 or MKV sources found.';
      sources.forEach(function(source) {
        var label = [source.info.height ? source.info.height + 'p' : '', source.info.format.toUpperCase(),
          source.provider].filter(Boolean).join(' · ');
        var button = node('button','',contents);
        button.className = 'nativeDownloadSource';
        node('span',label,button);
        node('span',source.size,button).className = 'nativeDownloadSize';
        button.onclick = function() {
          enqueue(episode,source);
          close();
          openNativeDownloads();
        };
      });
    });
  }

  if (episode || !getEpisodes) {
    chooseOne(episode || {id:m.id});
    return;
  }

  var episodes = getEpisodes();
  node('h2', 'Download episodes', contents);
  var current = node('button', episodes.current ? 'Current episode · ' + episodes.current.label : 'Current episode unavailable', contents);
  current.disabled = !episodes.current;
  current.onclick = function() { chooseOne(episodes.current); };

  var unwatched = episodes.unwatched;
  var season = node('button', 'Download all unwatched in this season (' + unwatched.length + ')', contents);
  season.disabled = !unwatched.length;
  if (episodes.historyError) node('p','Watched history is unavailable. You can download the current episode.',contents);
  season.onclick = function() {
    contents.textContent = '';
    var status = node('p','Finding the best compatible source for each episode…',contents);
    var choices = [], missing = [], index = 0;
    function next() {
      if (!alive) return;
      if (index === unwatched.length) {
        status.textContent = choices.length + ' episode(s) ready to queue.';
        if (missing.length) node('p','No compatible download for: ' + missing.join(', '),contents);
        if (!choices.length) return;
        node('button','Queue ' + choices.length + ' download(s)',contents).onclick = function() {
          choices.forEach(function(choice) { enqueue(choice.episode,choice.source); });
          close();
          openNativeDownloads();
        };
        return;
      }
      var episode = unwatched[index++];
      status.textContent = 'Checking episode ' + index + ' of ' + unwatched.length + '…';
      nativeDownloadSources(m,episode.id,function(sources) {
        if (sources.length) choices.push({episode:episode,source:sources[0]});
        else missing.push(episode.label);
        next();
      });
    }
    next();
  };
}

function nativeDownloadAction(actions, m, meta, getEpisodes) {
  var button = liteTitleDownloadButton(actions);
  if (!button) return;
  button.onclick = function() { nativeDownloadTitle(m,meta,getEpisodes,button); };
}

 // Battery diagnostics: only native start/end samples and explicit Settings refresh.
 var batteryReportData = null;
 window.liteBatteryReport = function(report) {
   batteryReportData = report;
   el('batteryEnabled').checked = !!report.enabled;
   el('labBuild4Comparison').checked = !!report.build4Comparison;
   el('labLegacyScheduler').checked = !!report.legacyScheduler;
   el('labLegacyMKVRanges').checked = !!report.labLegacyMKVRanges;
   el('labNativeMKVNetwork').checked = !!report.labNativeMKVNetwork;
   el('labCompressedMKV').checked = !!report.labCompressedMKV;
   el('labRenderer').value = report.labRenderer || 'apple';
   el('labProfilingMode').value = report.labProfilingMode || 'off';
   if(report.earlyBufferLimit!=null)el('batteryEarlyLimit').value=report.earlyBufferLimit;
   if(report.ongoingBufferLimit!=null)el('batteryOngoingLimit').value=report.ongoingBufferLimit;
   var out = el('batteryResults'); out.textContent = '';
   function line(parent, label, value) { node('p',label + ': ' + value,parent); }
   if (Array.isArray(report.mkvStartup) && report.mkvStartup.length) {
     var startup = node('details', '', out);
     node('summary', 'Recent MKV startup attempts', startup);
     report.mkvStartup.slice().reverse().forEach(function(attempt) {
       var list = node('ol', '', startup);
       attempt.forEach(function(entry) {
         node('li', entry.stage + (entry.detail ? ' · ' + entry.detail : ''), list);
       });
     });
   }
   function pct(v) { return typeof v==='number' && v>=0 ? Math.round(v*100)+'%' : 'Unavailable'; }
   function num(v) { return typeof v==='number' && isFinite(v) && v>=0 ? v.toFixed(1) : 'Unavailable'; }
   var c=report.current||{};
   var totals=report.totals||{}, current={seconds:0,drain:0};
   Object.keys(totals).forEach(function(key){
     if(key!==report.version && key.indexOf(report.version+' · ')!==0)return;
     current.seconds+=totals[key].seconds||0;
     current.drain+=totals[key].drain||0;
   });
   var seconds=current.seconds||0,drain=current.drain||0;
   function estimate(stat){
     return stat.seconds>=600&&stat.drain>0?stat.drain*3600/stat.seconds:null;
   }
   function confidence(stat){
     if(estimate(stat)===null)return 'Insufficient measured drain';
     if(stat.seconds<3600||stat.drain<5)return 'Preliminary';
     return 'More data available · brightness and sources still affect comparison';
   }
   function sampleSeconds(s){
     if(typeof s.observedSeconds==='number')return s.observedSeconds;
     return !s.interrupted&&s.start.charging===1&&s.end.charging===1&&
       s.end.battery>=0&&s.start.battery>=s.end.battery?s.seconds:0;
   }
   var rate=estimate(current);
   var graph=node('div','',out);
   graph.style.cssText='padding:12px 0;margin-bottom:12px;border-bottom:1px solid #444';
   node('h3','Battery consumption per hour',graph);
   var scale=Math.max(20,rate||0);
   [['Original Stremio Lite',20],['StremIOS benchmark',12],['Lab stretch target',8],['Apple rated video playback (up to 10 hours, new battery)',10],['Current v'+report.version,rate]].forEach(function(row,i){
     node('p',row[0]+' · '+(row[1]===null?'Collecting data':row[1].toFixed(1)+'%/hr'),graph);
     var track=node('div','',graph);track.style.cssText='height:14px;background:#303030;border-radius:5px;overflow:hidden';
     var bar=node('div','',track);bar.style.cssText='height:100%;background:'+['#777','#aaa','#ddd','#999','#fff'][i]+';width:'+(row[1]===null?0:row[1]/scale*100)+'%';
   });
   if(rate!==null){
     node('p','Improvement vs original: '+((20-rate)/20*100).toFixed(1)+'%',graph);
     if(rate>0)node('p','Estimated full battery playback: '+(100/rate).toFixed(1)+' hours',graph);
   }
   node('p',Math.round(seconds/60)+' combined unplugged playback minutes across eligible configurations. Preliminary result after 10 minutes and measurable drain.',graph);
   node('p',confidence(current),graph);
   var versions=node('details','',out);
   node('summary','Lifetime statistics by app version',versions);
   Object.keys(totals).sort().reverse().forEach(function(version){
     var stat=totals[version], everyday=stat.seconds>=600&&stat.drain>0?(stat.drain*3600/stat.seconds).toFixed(1)+'%/hr':'Collecting data';
     var benchmark=stat.benchmarkSeconds>=600&&stat.benchmarkDrain>0?(stat.benchmarkDrain*3600/stat.benchmarkSeconds).toFixed(1)+'%/hr':'Unavailable';
     line(versions,version,stat.sessions+' sessions · '+Math.round((stat.seconds||0)/60)+' min · Everyday '+everyday+
       ' · Controlled '+benchmark+(stat.eligibleSessions==null?' · Legacy aggregation':' · '+stat.eligibleSessions+' eligible'));
     var categories=stat.categories||{};
     if(version===report.version || stat.categories){
       ['AVPlayer','FSPlayer','Direct AVPlayer','Direct FSPlayer','Direct MP4','Direct MKV','Battery Saver ON','Battery Saver OFF','1080p','720p'].forEach(function(label){
         var sample=categories[label]||{},rate=estimate(sample);
         line(versions,label,(sample.eligibleSessions||0)+' eligible · '+Math.round((sample.seconds||0)/60)+
           ' min · '+(rate===null?'Collecting data':rate.toFixed(1)+'%/hr · '+(100/rate).toFixed(1)+' h estimated · '+confidence(sample)));
       });
     }
     Object.keys(stat.engines||{}).forEach(function(engine){
       var sample=stat.engines[engine],rate=sample.seconds>=600&&sample.drain>0?(sample.drain*3600/sample.seconds).toFixed(1)+'%/hr':'Collecting data';
       line(versions,engine,sample.sessions+' sessions · '+Math.round(sample.seconds/60)+' min · '+rate);
     });
   });
   line(out,'Device',report.device+' · iOS '+report.os+' · v'+report.version);
   line(out,'Battery',pct(c.battery));
   line(out,'Power state', ['Unknown','Unplugged','Charging','Full'][c.charging]||'Unknown');
   line(out,'Brightness',pct(c.brightness));
   line(out,'Thermal state',['Nominal','Fair','Serious','Critical'][c.thermal]||'Unknown');
   line(out,'Native process resident memory',num(c.memoryMB)+' MB');
   line(out,'Session history',(report.sessions||[]).length+' / 20');
   (report.sessions||[]).forEach(function(s,i){
     var d=node('details','',out);
     node('summary',new Date(s.date*1000).toLocaleString()+' · '+(s.engine.engine||'Unknown')+' · '+(sampleSeconds(s)>0?num((typeof s.observedDrain==='number'?s.observedDrain:(s.start.battery-s.end.battery)*100)*3600/sampleSeconds(s))+'%/hr'+(s.valid?'':' (everyday estimate)'):'Not comparable'),d);
     line(d,'Session elapsed',num(s.seconds/60)+' min');
     line(d,'Measured unplugged playback',num(sampleSeconds(s)/60)+' min');
     if(s.batteryLevelChanges!=null) line(d,'Battery level notifications',s.batteryLevelChanges);
     if(s.secondsSinceBatteryChange>=0) line(d,'Time since last battery notification',num(s.secondsSinceBatteryChange/60)+' min');
     if(s.eligible==null&&sampleSeconds(s)>=1800&&typeof s.observedDrain==='number'&&s.observedDrain<=0)
       node('p','Legacy review flag · Unchanged reading for at least 30 minutes. Historical totals are retained.',d);
     line(d,'Battery',pct(s.start.battery)+' → '+pct(s.end.battery));
     line(d,'Engine',s.engine.engine||'Unknown');
     if(s.engine.requestedEngine)line(d,'Requested engine',s.engine.requestedEngine);
     if(s.engine.saverAtStart!=null){
       line(d,'Battery Saver at start',s.engine.saverAtStart?'On':'Off');
       line(d,'Battery Saver changes',s.engine.saverChanges||0);
       line(d,'Source filter',s.engine.saverEligible?'MP4 H.264 metadata eligible':'No positive Saver eligibility');
       if(s.engine.saverRejected)line(d,'Incompatible source or fallback rejected','Yes');
       if(s.engine.saverRelaxed)line(d,'User turned off Battery Saver','Yes');
     }
     line(d,'Container',s.engine.format||'Unknown');
     line(d,'Playback interface',s.engine.interface||'Unavailable');
     [['Playback path','path'],['Engine selection','routeReason'],['Engine fallback','fallbackReason'],
       ['Decoder status','decoderStatus'],['Renderer','renderingBackend'],['Playback failure','playbackFailure']].forEach(function(field){
         line(d,field[0],s.engine[field[1]]||'Unavailable');
       });
     if(s.engine.startupSeconds!=null)line(d,'Playback startup',num(s.engine.startupSeconds)+' s');
     line(d,'VideoToolbox capability',s.engine.hardwareCapability||'Unavailable');
     line(d,'WebKit',s.engine.webKit||'Unavailable');
     line(d,'WebKit process CPU and memory','Unavailable via public API');
     line(d,'Bridge messages',s.bridgeToWeb==null?'Unavailable':s.bridgeToWeb+' to WebKit · '+s.bridgeFromWeb+' from WebKit');
     line(d,'Playback progress messages',s.engine.progressMessages==null?'Unavailable':s.engine.progressMessages);
     line(d,'Hardware decoding',s.engine.hardware||'Unverified');
     if (s.engine.engine === 'FSPlayer' && s.engine.gpuSubmissions != null) {
       [['Hardware session','hardwareSessionStatus'],['VideoToolbox frames','videoToolboxFrames'],
        ['Software frames rejected','softwareFramesRejected'],['Decoder initializations','decoderInitializations'],
        ['GPU submissions','gpuSubmissions'],['GPU completions','gpuCompletions'],
        ['Texture cache planes','textureCachePlanes'],['CPU upload planes','cpuUploadPlanes'],
        ['Drawable misses','drawableMisses'],['Unchanged refreshes skipped','unchangedRefreshes'],
        ['Audio underruns','audioUnderruns'],['Mean absolute clock drift (ms)','meanAbsClockDriftMs'],
        ['Max video ahead (ms)','videoAheadMaxMs'],['Max audio ahead (ms)','audioAheadMaxMs'],
        ['Engine buffering events','engineBufferEvents'],['Engine buffering (s)','engineBufferSeconds'],
        ['Presentation interruptions','presentationStalls'],['Longest interruption (s)','longestPresentationGap'],
        ['Automatic retriggers','recoveryAttempts'],['Confirmed recoveries','recoverySuccesses'],
        ['Unconfirmed recoveries','recoveryUnconfirmed'],['GPU submissions per elapsed second','gpuSubmissionsPerSecond'],['Configuration','configuration'],
        ['Renderer','renderer'],['Input','networkPath'],['Native samples accepted','nativeSamplesEnqueued'],
        ['Native backpressure misses','nativeBackpressureMisses'],['Native subtitle overlay commits','nativeSubtitleGPUCommits'],
        ['Packet queue configuration','packetQueueConfiguration'],['Queue descriptor allocations','queuePacketAllocations'],
        ['Queue descriptor reuses','queuePacketReuses'],['Unselected non-subtitle packets skipped','unselectedNonSubtitlePackets'],
        ['Resume seek requested (ms)','resumeIssuedMs'],['Resume seek elapsed (ms)','resumeSeekMs'],
        ['Video scheduler iterations','videoRefreshIterations'],['Demux read calls','demuxReadCalls'],
        ['AVIO bytes high-water','avioBytesReadHighWater'],['Audio callbacks','audioCallbacks'],
        ['Audio resample calls','audioResampleCalls'],['Display-link callbacks','displayLinkCallbacks'],
        ['Pre-engine startup (ms)','preEngineMs'],['First GPU completion (ms)','appFirstGPUMs'],
        ['GPU completion to loading dismissal (ms)','gpuToOverlayDismissMs'],['Open input (ms)','openInputMs'],
        ['Stream discovery (ms)','streamDiscoveryMs'],['Prepare (ms)','prepareMs'],['First engine output (ms)','decoderFirstOutputMs']
       ].forEach(function(field) {
         var value=s.engine[field[1]];
         if (value != null && (!/Ahead/.test(field[1]) || s.engine.clockSamples>0))
           line(d,field[0],typeof value==='number' ? Math.round(value*10)/10 : value);
       });
       if (s.engine.recoveryReasons && s.engine.recoveryReasons.length)
         line(d,'Recovery evidence',s.engine.recoveryReasons.join(' · '));
     }
     line(d,'Decoder evidence',s.engine.decoderEvidence||'Unavailable');
     if(s.engine.bufferEvents!=null)line(d,'Observed buffering',s.engine.bufferEvents+' events · '+num(s.engine.bufferSeconds)+' sec');
     if(s.engine.earlyBufferSeconds!=null)line(d,'Startup and ongoing buffering',num(s.engine.earlyBufferSeconds)+' / '+num(s.engine.ongoingBufferSeconds)+' sec');
     if(s.engine.nominalFPS>0)line(d,'Nominal frame rate',num(s.engine.nominalFPS)+' fps');
     if(s.engine.selectedAudioCodec)line(d,'Selected audio codec',s.engine.selectedAudioCodec);
     if(s.engine.indicatedBitrate>0)line(d,'Indicated bitrate',num(s.engine.indicatedBitrate/1000000)+' Mb/s');
     if(s.seconds>0&&s.bridgeToWeb!=null)
       line(d,'Bridge traffic per minute',num(s.bridgeToWeb*60/s.seconds)+' to WebKit · '+num(s.bridgeFromWeb*60/s.seconds)+' from WebKit');
     line(d,'Resolution',s.engine.resolution||'Unavailable');
     line(d,'Video codec',s.engine.codec||'Unavailable');
     line(d,'Dropped frames',s.engine.droppedFrames==null?'Unavailable':s.engine.droppedFrames);
     if(s.engine.droppedBeforeReady!=null)line(d,'Dropped frames before playback ready',s.engine.droppedBeforeReady);
     if(s.engine.droppedPercent!=null)line(d,'Dropped picture share',num(s.engine.droppedPercent)+'%');
     line(d,'Displayed pictures',s.engine.displayedPictures==null?'Unavailable':s.engine.displayedPictures);
     var cpu=s.end.cpuSeconds-s.start.cpuSeconds;
     line(d,'Native CPU time',num(cpu)+' sec (native process only)');
     if(s.seconds>0)line(d,'Native CPU utilisation',num(cpu*100/s.seconds)+'% of one core');
     line(d,'Native resident memory',num(s.start.memoryMB)+' → '+num(s.end.memoryMB)+' MB');
     line(d,'Brightness',pct(s.start.brightness)+' → '+pct(s.end.brightness));
     if(s.minBrightness!=null)line(d,'Observed brightness range',pct(s.minBrightness)+'–'+pct(s.maxBrightness));
     line(d,'Thermal state (start/end)',s.start.thermal+' / '+s.end.thermal);
     line(d,'End reason',s.result);
     if(!s.valid) node('p',(s.eligible===false||sampleSeconds(s)<=0?'Excluded: ':'Everyday only: ')+
       (s.reasons&&s.reasons.length?s.reasons.join(', '):s.interrupted?'Legacy interruption with unknown power state':'Legacy sample ineligible'),d);
   });
   el('batteryStatus').textContent='Battery readings are device-wide and coarse. Short unchanged readings can contribute to everyday totals. Unchanged readings of 30 minutes or more stay in history for review. Multiple short episodes can contribute together.';
 };
 function nativeSaveBufferLimits(){
   var early=el('batteryEarlyLimit'),ongoing=el('batteryOngoingLimit');
   if(early.value!==''&&ongoing.value!=='')nativeSend('batteryBufferLimits',{early:Number(early.value),ongoing:Number(ongoing.value)});
 }
 el('batteryEarlyLimit').onchange=el('batteryOngoingLimit').onchange=nativeSaveBufferLimits;
 el('labLegacyMKVRanges').onchange=function(){nativeSend('labLegacyMKVRanges',{enabled:this.checked})};
 el('labNativeMKVNetwork').onchange=function(){nativeSend('labNativeMKVNetwork',{enabled:this.checked})};
 el('labCompressedMKV').onchange=function(){nativeSend('labCompressedMKV',{enabled:this.checked})};
 ['labBuild4Comparison','labLegacyScheduler','labRenderer','labProfilingMode'].forEach(function(id){
   el(id).onchange=function(){nativeSend('labExperiment',{build4:el('labBuild4Comparison').checked,legacy:el('labLegacyScheduler').checked,renderer:el('labRenderer').value,profiling:el('labProfilingMode').value})};
 });
 el('labExportRaw').onclick=function(){nativeSend('labExportRaw')};
 el('batteryRefresh').onclick=function(){nativeSend('batteryReport')};
 el('batteryEnabled').onchange=function(){nativeSend('batteryEnabled',{enabled:this.checked})};
 el('batteryClear').onclick=function(){if(confirm('Clear local battery diagnostic history?'))nativeSend('batteryClear')};
 el('batteryCopy').onclick=function(){
   if(!batteryReportData){nativeSend('batteryReport');el('batteryStatus').textContent='Refresh first, then copy.';return}
   nativeSend('batteryCopy',{report:JSON.stringify(batteryReportData,null,2)});
   el('batteryStatus').textContent='Diagnostic report sent to clipboard.';
 };
 el('settingsNav').addEventListener('click',function(){nativeSend('batteryReport')});

var liteIndexedCues, liteCaptionIndex, liteCaptionEnds;
function liteNativeCaptionAt(time) {
  if (liteIndexedCues !== cues) {
    liteIndexedCues = cues;
    liteCaptionIndex = cues.slice().sort(function(a,b){return a.start-b.start;});
    liteCaptionEnds = [];
    var end = -Infinity;
    liteCaptionIndex.forEach(function(cue){
      end = Math.max(end,cue.end);
      liteCaptionEnds.push(end);
    });
  }
  var low = 0, high = liteCaptionIndex.length;
  while (low < high) {
    var middle = Math.floor((low+high)/2);
    if (liteCaptionIndex[middle].start <= time) low = middle+1;
    else high = middle;
  }
  var lines = [];
  for (var i = low-1; i >= 0 && liteCaptionEnds[i] > time; i--) {
    if (liteCaptionIndex[i].end > time) lines.push(liteCaptionIndex[i].text);
  }
  return lines.reverse().join('\n');
}

var nativeUIKitMenuObserver, nativeUIKitMenuType, nativeUIKitActions = Object.create(null);
var nativeUIKitMenuSerial = 0;
var nativeUIKitMenuBack, nativeUIKitMenuSignature, nativeUIKitSeasonPicker;
var nativeUIKitOnline = !!window.liteNativeUIKit;
var nativeUIKitPendingState;
function nativeUIKitPrepare(media,title){
  if(!nativeUIKitOnline)return;
  nativeUIKitPendingState={token:'prepare-'+String(++nativeToken)};
  document.documentElement.classList.add('nativePlayback');
  nativeSend('preparePlayback',{token:nativeUIKitPendingState.token,
    configuration:nativeUIKitConfiguration({mediaType:media.type},title,media)});
}
function nativeUIKitDismissPending(){
  if(!nativeUIKitPendingState)return;
  nativeSend('dismissPlayback',{token:nativeUIKitPendingState.token});
  nativeUIKitPendingState=null;
  nativeUIKitStopMenu();
  document.documentElement.classList.remove('nativePlayback');
}

function nativeUIKitPost(payload) {
  var rec=playingRecord,state=rec&&rec.native||nativeUIKitPendingState;
  if(!nativeUIKitOnline||!state)return;
  payload.token=state.token;
  nativeSend('interface',payload);
}

function nativeUIKitConfiguration(rec,title,media) {
  var seg=rec.segments||{}, cat=rec.catalogSegments||{}, next=rec.nextDownloaded||nextVideos[rec.video];
  function pair(values){return values&&values.length===2 ? values.map(function(time){return time/1000}) : []}
  media=media||rec.titleMeta||{};
  var artwork=[], item=String(media.item||media.id||rec.item||'').split(':')[0];
  function add(url){
    if(!/^(https:\/\/|data:image\/jpeg;base64,)/i.test(url||''))return;
    var resized=liteBackdropVersions(url,1024)[0];
    if(artwork.indexOf(resized)<0)artwork.push(resized);
  }
  [media.litePreferredBackdrop,media.loadingBackdrop,media.background,media.backdrop].forEach(add);
  if(/^tt[0-9]+$/.test(item)&&!rec.offline)add('https://images.metahub.space/background/large/'+item+'/img');
  [media.artwork,media.poster].forEach(add);
  return {title:title||rec.nativeTitle||media.name||'Video',
    artwork:artwork[0]||'',artworkCandidates:artwork,
    batterySaver:nativeSaverEnabled,
    series:rec.mediaType==='series'&&!rec.offline, offline:!!rec.offline, hasNext:!!next,
    intro:seg.intro?[seg.intro.from,seg.intro.to]:[], outro:seg.outro||0,
    catalogIntro:pair(cat.intro),catalogOutro:pair(cat.outro)};
}

function nativeUIKitConfigure() {
  var rec=playingRecord,state=rec&&rec.native;
  if(!nativeUIKitOnline||!state)return;
  var configuration=nativeUIKitConfiguration(rec);
  var signature=JSON.stringify(configuration);
  if(signature===state.configurationSignature)return;
  state.configurationSignature=signature;
  nativeUIKitPost({configuration:configuration});
}

function nativeUIKitRememberResume(rec,time,duration){
  if(!auth||rec.account!==auth||!rec.item||!rec.video||rec.awaitResume||time<1||duration<=0)return;
  var existing=libraryItems.filter(function(item){return item._id===rec.item})[0];
  if(existing&&Date.parse(existing._mtime||0)>rec.started)return;
  var base=existing||temporaryPlaybackItem(rec);
  var item=Object.assign({},base,{state:Object.assign({},base.state,{video_id:rec.video,
    timeOffset:Math.round(time*1000),duration:Math.round(duration*1000)}),_mtime:new Date().toISOString()});
  if(item.removed)item.temp=true;
  libraryItems=libraryItems.filter(function(entry){return entry._id!==rec.item});
  libraryItems.push(item);
  homeProgressEpoch++;
  renderContinue();
}

function nativeUIKitCaptions() {
  var rec=playingRecord,state=rec&&rec.native;
  if(!nativeUIKitOnline||!state||state.phase!=='ready')return;
  var drift=liteSubtitleDrift||{}, level=pref('subtitleBackground','soft');
  var size=Number(el('subSize').value)||22;
  var model={delay:Number(el('subDelay').value)||0,rate:drift.rate||0,
    anchor:(drift.anchor||0)+(drift.base||0), position:Number(pref('subtitlePosition','0'))||0,
    opacity:({off:0,light:.25,medium:.45,soft:.65,dark:.85,black:1})[level],
    size:size};
  var signature=JSON.stringify(model);
  if(state.captionCues===cues&&state.captionStyle===signature)return;
  state.captionStyle=signature;
  if(state.captionCues!==cues){
    state.captionCues=cues;
    model.cues=cues.slice().sort(function(a,b){return a.start-b.start}).map(function(cue){
      return [cue.start,cue.end,cue.text];
    });
  }
  nativeUIKitPost({captions:model});
}

function nativeUIKitStopMenu() {
  if(nativeUIKitMenuObserver)nativeUIKitMenuObserver.disconnect();
  nativeUIKitMenuObserver=null;
  nativeUIKitMenuType='';
  nativeUIKitMenuBack=null;
  nativeUIKitSeasonPicker=null;
  nativeUIKitMenuSignature='';
  nativeUIKitActions=Object.create(null);
}

function nativeUIKitAction(callback) {
  var id=String(++nativeUIKitMenuSerial);
  nativeUIKitActions[id]=callback;
  return id;
}

function nativeUIKitRow(rows,title,action,detail,artwork,kind) {
  var row={title:title,kind:kind||'choice'};
  if(detail)row.detail=detail;
  if(artwork)row.artwork=artwork;
  if(action)row.id=nativeUIKitAction(action);
  rows.push(row);
  return row;
}

function nativeUIKitSendMenu(menu) {
  var signature=JSON.stringify(menu);
  if(signature===nativeUIKitMenuSignature)return;
  nativeUIKitMenuSignature=signature;
  nativeUIKitPost({menu:menu});
}

function nativeUIKitMirrorMenu(mode) {
  var panel=el('litePanelContent');
  if(!panel||!nativeUIKitOnline)return;
  nativeUIKitStopMenu();
  nativeUIKitMenuType=mode;
  var title=panel.querySelector('h3'),section=null;
  function showMain(){section=null;draw()}
  function visible(element){return element&&!element.closest('[hidden]')}
  function addSubtitleRows(rows){
    if(section){
      if(!visible(section)){section=null;return addSubtitleRows(rows)}
      Array.prototype.forEach.call(section.options,function(option){
        if(option.hidden)return;
        var row=nativeUIKitRow(rows,option.textContent,option.disabled?null:function(){
          section.value=option.value;
          section.dispatchEvent(new Event('change',{bubbles:true}));
          showMain();
        });
        row.selected=option.selected;
      });
      return;
    }
    function choice(id,label){
      var select=el(id);
      if(!visible(select))return;
      var selected=select.options[select.selectedIndex];
      var row=nativeUIKitRow(rows,label,function(){section=select;draw()},
        selected?selected.textContent:'Off');
      row.opens=true;
    }
    function step(id,label){
      var output=el(id);
      if(!output)return;
      var buttons=output.parentNode.querySelectorAll('button');
      var row=nativeUIKitRow(rows,label,null,output.textContent,null,'step');
      if(buttons[0]&&!buttons[0].disabled)row.decrease=nativeUIKitAction(function(){buttons[0].click();draw()});
      if(buttons[1]&&!buttons[1].disabled)row.increase=nativeUIKitAction(function(){buttons[1].click();draw()});
    }
    nativeUIKitRow(rows,'Tracks',null,null,null,'section');
    choice('subtitleSelect','External track');
    choice('liteEmbeddedSubtitleSelect','Embedded track');
    nativeUIKitRow(rows,'Timing',null,null,null,'section');
    step('liteSubtitleDelayReadout','Subtitle delay');
    var sync=el('liteAutoSyncToggle');
    if(sync){
      var row=nativeUIKitRow(rows,'Auto Sync',function(){sync.click();draw()});
      row.selected=liteAutoSyncEnabled();
    }
    ['subtitleStatus','liteAutoSyncStatus'].forEach(function(id){
      var status=el(id);
      if(status&&status.textContent.trim())nativeUIKitRow(rows,status.textContent.trim(),null,null,null,'message');
    });
    nativeUIKitRow(rows,'Appearance',null,null,null,'section');
    choice('subSize','Font size');
    choice('subtitleBackground','Background opacity');
    step('liteSubtitlePositionReadout','Vertical position');
  }
  function addRows(rows){
    Array.prototype.forEach.call(panel.querySelectorAll('h4,p,button'),function(element){
      if(!visible(element))return;
      if(element.tagName==='BUTTON'){
        var img=element.querySelector('img');
        var text=element.getAttribute('aria-label')||element.textContent.trim(),detail;
        if(element.classList.contains('litePostCard')){
          text=element.querySelector('strong').textContent;
          detail=Array.prototype.map.call(element.querySelectorAll('small,.litePostAction'),function(label){return label.textContent}).join(' · ');
        }
        if(element.classList.contains('liteSourceChoice')){
          text=element.getAttribute('data-native-source')||text;
          detail=element.getAttribute('data-native-provider');
          if(element.hasAttribute('aria-current'))detail=(detail?detail+' · ':'')+'Current source';
        }
        if(!text)return;
        var row=nativeUIKitRow(rows,text,element.disabled?null:function(){element.click();draw()},
          detail,img&&(img.getAttribute('src')||img.getAttribute('data-art')));
        row.selected=element.getAttribute('aria-pressed')==='true'||element.hasAttribute('aria-current');
        row.current=element.hasAttribute('aria-current');
      }else{
        var text=element.textContent.trim();
        if(text)nativeUIKitRow(rows,text,null,null,null,element.tagName==='H4'?'section':'message');
      }
    });
  }
  function draw(){
    if(nativeUIKitMenuType!==mode)return;
    if(el('litePlayerPanel').hidden){nativeUIKitStopMenu();nativeUIKitPost({dismissMenu:true});return}
    var rows=[];
    nativeUIKitActions=Object.create(null);
    nativeUIKitMenuSerial=0;
    if(mode==='subtitles')addSubtitleRows(rows);
    else addRows(rows);
    nativeUIKitMenuBack=section?showMain:null;
    var label=section&&panel.querySelector('label[for="'+section.id+'"]');
    nativeUIKitSendMenu({title:label?label.textContent:title?title.textContent:'Playback',
      page:mode+(section?':'+section.id:''),back:!!section,rows:rows});
  }
  if(window.MutationObserver){
    nativeUIKitMenuObserver=new MutationObserver(draw);
    nativeUIKitMenuObserver.observe(panel,{subtree:true,childList:true,characterData:true,
      attributes:true,attributeFilter:['disabled','hidden','src','aria-pressed','aria-current']});
    nativeUIKitMenuObserver.observe(el('litePlayerPanel'),{attributes:true,attributeFilter:['hidden']});
  }
  draw();
}

function nativeUIKitEpisodes(season) {
  nativeUIKitStopMenu();
  nativeUIKitMenuType='episodes';
  var ctx=liteEpisodeContext,rec=playingRecord;
  if(!ctx||!rec||ctx.item!==rec.item)return;
  var list=ctx.videos,keys=[],history={};
  try{history=watchState(ctx.item,watchIds(list))}catch(error){}
  list.forEach(function(ep){var key=String(ep.season==null?'Other':ep.season);if(keys.indexOf(key)<0)keys.push(key)});
  keys.sort(liteSeasonOrder);
  var current=list.filter(function(ep){return ep.id===rec.video})[0];
  if(season==null)season=current&&current.season!=null?String(current.season):keys[0];
  function title(key){return key==='0'?'Specials':key==='Other'?'Other episodes':'Season '+key}
  function draw(){
    if(playingRecord!==rec||nativeUIKitMenuType!=='episodes')return;
    var rows=[];
    nativeUIKitActions=Object.create(null);
    nativeUIKitMenuSerial=0;
    list.filter(function(ep){return String(ep.season==null?'Other':ep.season)===season})
      .sort(function(a,b){return a.episode-b.episode}).forEach(function(ep){
      var percent=liteEpisodeProgress(ctx.item,ep.id,history[ep.id]);
      var released=!ep.released||Date.parse(ep.released)<=Date.now();
      var row=nativeUIKitRow(rows,displayTitle(ep.title||ep.name,'Episode '+ep.episode),released?function(){
        nativeUIKitStopMenu();nativeUIKitPost({dismissMenu:true});
        if(ep.id!==rec.video)ctx.play(ep.id);
      }:null,'E'+ep.episode+(ep.id===rec.video?' · Now playing':percent?' · '+percent+'% watched':released?'':' · Upcoming'),
      liteEpisodeArtworkCandidates(ep,ctx.meta,rec.titleMeta||{}));
      row.current=row.selected=ep.id===rec.video;
      if(percent>0)row.progress=percent;
    });
    nativeUIKitSendMenu({title:title(season),page:'episodes:'+season,seasonPicker:keys.length>1,
      focusCurrent:true,rows:rows});
  }
  draw();
  nativeUIKitSeasonPicker=function(){
    nativeUIKitMenuType='seasons';
    nativeUIKitMenuBack=function(){nativeUIKitEpisodes(season)};
    nativeUIKitActions=Object.create(null);
    var rows=[];
    keys.forEach(function(key){
      nativeUIKitRow(rows,title(key),function(){nativeUIKitEpisodes(key)}).selected=key===season;
    });
    nativeUIKitSendMenu({title:'Choose season',page:'seasons',back:true,rows:rows});
  };
  if(season==='0')liteLoadSpecialArtwork(ctx,draw);
}

window.liteNativeInterfaceAction = function(token, action, value, confirmedTime, seekSequence) {
  var rec=playingRecord;
  if(nativeUIKitPendingState&&nativeUIKitPendingState.token===token){
    if(action==='batterySaver')nativeSetBatterySaver(!nativeSaverEnabled);
    else if(action==='close'){nativeUIKitDismissPending();el('liteClose').click()}
    else if(action==='sources'){el('liteSources').click();nativeUIKitMirrorMenu('sources')}
    else if(action==='dismissMenu'){nativeUIKitStopMenu();liteClosePanel()}
    else if(action==='select'&&nativeUIKitActions[value])nativeUIKitActions[value]();
    return;
  }
  if(!rec||!rec.native||rec.native.token!==token)return;
  if(typeof confirmedTime==='number'&&confirmedTime>=0&&!rec.native.seekPending&&
     seekSequence===(rec.native.seekSequence||0))rec.native.time=confirmedTime;
  if(action==='batterySaver'){
    nativeSetBatterySaver(!nativeSaverEnabled);
    nativeUIKitConfigure();
  }else if(action==='close'){
    nativeUIKitStopMenu();
    el('liteClose').click();
  }else if(action==='pause'||action==='resume'){
    rec.native.paused=action==='pause';
    if(rec.native.paused){liteStopAutoSync();liteCheckpoint()}
  }else if(action==='episodes'){
    nativeUIKitEpisodes();
  }else if(action==='dismissMenu'){
    nativeUIKitStopMenu();liteClosePanel();
  }else if(action==='seasons'){
    if(nativeUIKitSeasonPicker)nativeUIKitSeasonPicker();
  }else if(action==='menuBack'){
    if(nativeUIKitMenuBack)nativeUIKitMenuBack();
  }else if(action==='select'){
    var callback=nativeUIKitActions[value];
    if(callback)callback();
  }else if(action==='skip'){
    if(Number(value)>=rec.native.time)rec.native.time=Number(value);
    liteUpdateSkip();
    if(!el('liteSkipSegment').hidden)el('liteSkipSegment').click();
  }else if(action==='next'){
    if(rec.offline&&rec.nextDownloaded){rec.skipToNext=true;rec.finishOffline()}
    else el('nextEpisode').click();
  }else if(action==='previous'){
    el('litePrevious').click();
  }else{
    var buttons={subtitles:'liteSubs',audio:'liteAudio',sources:'liteSources'};
    if(buttons[action]){el(buttons[action]).click();nativeUIKitMirrorMenu(action)}
  }
};
