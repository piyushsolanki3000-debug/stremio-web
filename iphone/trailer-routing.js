function phoneYouTubeID(value) {
  if (value && typeof value === 'object')
    return phoneYouTubeID(value.ytId || value.source || value.key || value.url);
  if (typeof value !== 'string') return '';
  value = value.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
  try {
    var url = new URL(value), id = '', parts = url.pathname.split('/');
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    if (url.hostname === 'youtu.be') id = parts[1];
    else if (/^(?:(?:www|m)\.)?youtube\.com$/.test(url.hostname))
      id = url.pathname === '/watch' ? url.searchParams.get('v') :
        /^(embed|shorts|live|v)$/.test(parts[1]) ? parts[2] : '';
    return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : '';
  } catch (error) { return ''; }
}
