function pixaDownloadJSON(data,name){
  var url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
  var link=document.createElement('a');link.href=url;link.download=name;
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(function(){URL.revokeObjectURL(url);},15000);
}
function pixaMedia(action,data){
  if(action==='piExport'&&data&&typeof data.json==='string')
    pixaDownloadJSON(data.json,data.transfer?'Pixa-Configuration.json':'Pixa-Backup.json');
  if(action==='macTrailer'&&data&&/^[A-Za-z0-9_-]{11}$/.test(data.video))
    window.open('https://www.youtube.com/watch?v='+data.video,'_blank','noopener,noreferrer');
}
function pixaSubtitleAPI(action,value){
  value=value||{};
  return pixaStore('subtitleGet',null).then(function(config){
    if(!config.key||/[\r\n]/.test(config.key))throw new Error('Set an OpenSubtitles.com API key in Settings.');
    var login=action==='osLogin',download=action==='osDownload';
    var root=config.base==='https://vip-api.opensubtitles.com'&&!login?config.base:'https://api.opensubtitles.com';
    var headers={'Api-Key':config.key,'Accept':'application/json'};
    if(config.token&&!login)headers.Authorization='Bearer '+config.token;
    var body=null;
    if(login)body={username:value.username,password:value.password};
    if(download){
      if(!Number.isSafeInteger(value.id)||value.id<1)throw new Error('Invalid subtitle file.');
      body={file_id:value.id,sub_format:'srt'};
    }
    var url=root+'/api/v1/'+(login?'login':download?'download':'subtitles');
    if(body)headers['Content-Type']='application/json';
    else{
      var keys=['imdb_id','tmdb_id','parent_imdb_id','parent_tmdb_id','query','year','season_number','episode_number','languages','moviehash','type'];
      if(action==='osTest')value={imdb_id:'1375666'};
      url+='?'+keys.filter(function(key){return value[key];}).map(function(key){return key+'='+encodeURIComponent(value[key]);}).join('&');
    }
    return fetch(url,{method:body?'POST':'GET',headers:headers,body:body&&JSON.stringify(body),
      credentials:'omit',redirect:'error',cache:'no-store'}).catch(function(){
      throw new Error('This browser could not access OpenSubtitles directly. Its browser request or CORS policy may block this provider.');
    }).then(function(response){
      if(!response.ok)throw new Error('OpenSubtitles returned HTTP '+response.status+'. Check your API key, account and quota.');
      return response.json();
    }).then(function(result){
      if(login){
        if(typeof result.token!=='string'||!result.token)throw new Error('OpenSubtitles did not issue a session token.');
        return pixaStore('subtitlePut',{key:config.key,token:result.token,
          base:result.base_url==='vip-api.opensubtitles.com'||result.base_url==='https://vip-api.opensubtitles.com'?
            'https://vip-api.opensubtitles.com':'https://api.opensubtitles.com'});
      }
      if(!download)return result;
      var link=new URL(result.link);
      if(link.protocol!=='https:'||link.username||link.password||
        !/(^|\.)opensubtitles\.(com|org)$/.test(link.hostname))throw new Error('Unsupported subtitle download host.');
      return fetch(link.href,{credentials:'omit',redirect:'error',cache:'no-store'}).then(function(response){
        if(!response.ok)throw new Error('Subtitle download could not be read.');
        return response.text();
      }).then(function(text){
        if(text.length>2000000)throw new Error('Subtitle file is too large.');
        return {text:text,remaining:result.remaining};
      });
    });
  });
}
function pixaBridge(action,value){
  if(action==='transferEncrypt'||action==='transferDecrypt')return pixaTransfer(action,value);
  if(action.indexOf('os')===0)return pixaSubtitleAPI(action,value);
  // Browser image loading and the artwork-only service worker replace the native thumbnail bridge.
  if(action==='posterThumbnail')return Promise.resolve(value);
  return pixaStore(action,value);
}
