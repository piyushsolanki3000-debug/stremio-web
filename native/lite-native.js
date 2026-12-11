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
  var format = formatFrom(ext && ext[1]) || formatFrom(hints.filename) ||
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

function nativeSourceRank(st, info, provider, index) {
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
  var preference = (pref('preferredProvider','') === provider ? 60 : 0) +
    (pref('lastGoodProvider','') === provider ? 25 : 0);
  return quality + preference + (cached ? 110 : 0) + (avc ? 20 : 0) +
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

function nativeControl(command, time) {
  var state = playingRecord && playingRecord.native;
  if (state) nativeSend('control', {token:state.token, command:command, time:time || 0});
}

function closeNativePlayback() {
  if (playingRecord && playingRecord.native) {
    nativeControl('close');
    playingRecord.native.phase = 'closed';
  }
  document.documentElement.classList.remove('nativePlayback');
}

// The Lite player owns the controls. Present native playback state through
// its video element so its gestures, seekbar and subtitle overlay stay in use.
function bindNativeVideo() {
  var prototype = HTMLMediaElement.prototype;
  var webPlay = v.play, webPause = v.pause;
  function state() { return playingRecord && playingRecord.native; }
  ['currentTime','duration','paused','readyState'].forEach(function(key) {
    var property = Object.getOwnPropertyDescriptor(prototype, key);
    var descriptor = {configurable:true, get:function() {
      var native = state();
      if (!native) return property.get.call(this);
      if (key === 'currentTime') return native.time;
      if (key === 'duration') return native.duration || NaN;
      if (key === 'paused') return native.paused || native.phase !== 'ready';
      return native.phase === 'ready' ? 4 : 0;
    }};
    if (key === 'currentTime') descriptor.set = function(time) {
      var native = state();
      if (!native) property.set.call(this, time);
      else if (native.phase === 'ready' && isFinite(time)) nativeControl('seek',time);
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
  document.documentElement.classList.add('nativePlayback');
  rec.native = {token: String(++nativeToken), phase:'loading', time:0, duration:0, paused:false};
  nativeSend('play', {token:rec.native.token, url:rec.url, title:title,
    format:info.format, offset:rec.target || 0});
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

window.liteNativePlayback = function(token, event, time, duration) {
  var rec = playingRecord, state = rec && rec.native;
  if (!state || token !== state.token) return;
  if (state.phase === 'closed' && event !== 'closed') return;
  state.time = time;
  state.duration = duration;
  if (event === 'ready') {
    state.phase = 'ready';
    rec.awaitResume = false;
    el('resumeTap').hidden = true;
    el('videoWrap').classList.remove('resumeLoading');
    el('litePlayerStatus').textContent = '';
    v.dispatchEvent(new Event('playing'));
    v.ontimeupdate();
    return;
  }
  if (event === 'failed') {
    state.phase = 'failed';
    document.documentElement.classList.remove('nativePlayback');
    if (rec.offline) {
      show('nativeDownloads');
      el('nativeDownloadStatus').textContent = 'This download could not play.';
    } else if (!rec.automatic) {
      el('litePlayerStatus').textContent = 'Playback failed. Choose another source.';
      liteShowSources();
    }
    return;
  }
  if (event === 'progress') {
    v.ontimeupdate();
    var now = Date.now();
    if (time >= 15 && rec.provider && !rec.providerSaved && rec.account === auth) {
      rec.providerSaved = true;
      putPref('lastGoodProvider', rec.provider);
    }
    if (!rec.lastNativeSave || now - rec.lastNativeSave > 5000) {
      rec.lastNativeSave = now;
      saveLocal();
    }
    if (el('autoSync').checked && now - (rec.lastCloudAttempt || rec.started) > (rec.lastCloudAttempt ? 30000 : 5000)) {
      rec.lastCloudAttempt = now;
      syncProgress(true);
    }
    return;
  }
  state.phase = 'closed';
  saveLocal();
  if (event === 'ended' && rec.item && rec.account === auth) {
    try { localStorage.removeItem('liteProgress:' + rec.item + ':' + rec.video); } catch (e) {}
  }
  function done() {
    if (playingRecord !== rec) return;
    if (rec.offline) { show('nativeDownloads'); return; }
    if (event === 'ended' && el('autoNext').checked && nextVideos[rec.video])
      el('nextEpisode').click();
    else if (event === 'ended' && rec.titleMeta) litePostPlay(rec);
  }
  if (event === 'ended' && auth && rec.account === auth && rec.item && el('autoSync').checked)
    finishCloud(rec, done);
  else {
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
  rec.account = auth;
};

function openNativeDownloads() {
  show('nativeDownloads');
  nativeSend('list');
}

window.liteNativeDownloads = function(items) {
  var root = el('nativeDownloadRows');
  root.textContent = '';
  if (!items.length) {
    node('p', 'No downloads yet.', root);
    return;
  }
  items.forEach(function(item) {
    var row = node('article', '', root);
    node('strong', item.title, row);
    var labels = {downloading:'Downloading', pausing:'Pausing', paused:'Paused',
      failed:'Download failed', complete:'Ready offline'};
    var percent = item.total > 0 ? Math.min(100, Math.floor(100 * item.bytes / item.total)) : null;
    var amount = item.state === 'complete' ? '' :
      ' · ' + (percent === null ? (item.bytes / 1048576).toFixed(1) + ' MB' : percent + '%');
    node('p', labels[item.state] + amount + (item.error ? ' · ' + item.error : ''), row);
    if (item.state === 'downloading' || item.state === 'pausing') {
      var progress = node('progress', '', row);
      progress.setAttribute('aria-label', 'Download progress');
      progress.max = 100;
      if (percent !== null) progress.value = percent;
    }
    var controls = node('div', '', row);
    controls.className = 'nativeDownloadActions';
    function action(label, command) {
      return node('button', label, controls).onclick = function() {
        nativeSend(command, {id:item.id});
      };
    }
    if (item.state === 'complete') {
      var play = node('button', 'Play offline', controls);
      play.disabled = item.format === 'mkv' && !el('nativeMkv').checked;
      play.onclick = function() {
        saveLocal();
        el('nativeDownloadStatus').textContent = '';
        var token = String(++nativeToken);
        playingRecord = {offline:true, started:Date.now(), awaitResume:true,
          native:{token:token, phase:'loading', time:0, duration:0, paused:false}};
        show('player');
        el('nextEpisode').hidden = true;
        liteEnter({name:item.title,type:'movie'}, '');
        el('liteSources').hidden = true;
        el('litePlayerStatus').textContent = 'Loading download…';
        document.documentElement.classList.add('nativePlayback');
        nativeSend('play', {token:token, id:item.id});
      };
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
};

el('nativeMkv').checked = localStorage.getItem('liteNativeMkv') !== 'off';
el('nativeMkv').onchange = function() {
  localStorage.setItem('liteNativeMkv', this.checked ? 'on' : 'off');
  el('compat').onchange();
  nativeSend('list');
};
el('nativeDownloadsNav').onclick = el('nativeOfflineNav').onclick = openNativeDownloads;
el('nativeDownloadBack').onclick = function() { show(auth ? 'homePanel' : 'signInPanel'); };
