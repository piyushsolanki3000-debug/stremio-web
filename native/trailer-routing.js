function liteYouTubeID(value) {
  if (value && typeof value === 'object') {
    return liteYouTubeID(value.ytId) || liteYouTubeID(value.source) ||
      liteYouTubeID(value.key) || liteYouTubeID(value.url);
  }
  if (typeof value !== 'string') return '';
  value = value.trim();
  var pattern = /^[A-Za-z0-9_-]{11}$/;
  if (pattern.test(value)) return value;
  if (!/^https?:\/\//i.test(value)) return '';
  var link = document.createElement('a');
  link.href = value;
  var path = link.pathname.split('/'), id = '';
  if (link.hostname === 'youtu.be') id = path[1];
  if (/^(?:(?:www|m)\.)?youtube\.com$/.test(link.hostname)) {
    if (link.pathname === '/watch') id = (/(?:[?&])v=([^&]+)/.exec(link.search) || [])[1];
    else if (/^(embed|shorts|live|v)$/.test(path[1])) id = path[2];
  }
  return pattern.test(id || '') ? id : '';
}
function liteDiscoverTrailer(value,title) {
  var id = liteYouTubeID(value);
  if (id) nativeSend('openTrailer',{video:id,title:title||'YouTube'});
}
window.liteTrailerDiagnostics = function(report) {
  el('liteTrailerDiagnosticText').textContent = report;
};
