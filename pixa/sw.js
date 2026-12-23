var APP='pixa-shell-v0.6.0-1', ART='pixa-art-v1', CAP=180;
var SHELL=['./','./index.html','./pixa.css','./brand-loader.js','./storage.js',
  './transfer-crypto.js','./bridge.js','./manifest.webmanifest','./offline.html','./trailer.html'];
var hits=0, network=0, total=0, trim=Promise.resolve(), generation=0;

self.addEventListener('install',function(event){
  event.waitUntil(caches.open(APP).then(function(cache){return cache.addAll(SHELL);}));
});
self.addEventListener('activate',function(event){
  event.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(key){return key.indexOf('pixa-shell-')===0&&key!==APP;})
      .map(function(key){return caches.delete(key);}));
  }).then(function(){return self.clients.claim();}));
});
function article(request){
  var epoch=generation;
  return caches.open(ART).then(function(cache){
    return cache.match(request).then(function(hit){
      if(hit){hits++;return hit;}
      var started=Date.now();network++;
      return fetch(request).then(function(response){
        total+=Date.now()-started;
        if((response.ok||response.type==='opaque')&&epoch===generation){
          var copy=response.clone();
          trim=trim.catch(function(){}).then(function(){
            if(epoch!==generation)return;
            return cache.keys().then(function(keys){
              return Promise.all(keys.slice(0,Math.max(0,keys.length-CAP+1)).map(function(key){return cache.delete(key);}));
            }).then(function(){if(epoch===generation)return cache.put(request,copy);});
          }).catch(function(){});
          return trim.then(function(){return response;});
        }
        return response;
      });
    });
  });
}
self.addEventListener('fetch',function(event){
  var request=event.request,url=new URL(request.url),scope=new URL(self.registration.scope);
  if(request.method!=='GET'||!event.clientId&&request.mode!=='navigate')return;
  if(url.origin==='https://image.tmdb.org'&&request.destination==='image'&&!url.search&&
    /^\/t\/p\/w(?:92|154|185|300|342|500|780|1280)\/[\w.-]+$/.test(url.pathname)){
    event.respondWith(article(request));return;
  }
  if(url.origin!==scope.origin||url.pathname.indexOf(scope.pathname)!==0||url.search)return;
  var local='./'+url.pathname.slice(scope.pathname.length);
  if(SHELL.indexOf(local)<0&&local!=='./')return;
  event.respondWith(fetch(request).catch(function(){return caches.open(APP).then(function(cache){
    return cache.match(request).then(function(hit){return hit||cache.match('./offline.html');});
  });}));
});
self.addEventListener('message',function(event){
  var port=event.ports[0],action=event.data&&event.data.action;
  if(!port||['stats','clear'].indexOf(action)<0)return;
  if(action==='clear'){generation++;hits=network=total=0;}
  var work=action==='clear'?trim.catch(function(){}).then(function(){return caches.delete(ART);}):Promise.resolve();
  event.waitUntil(work.then(function(){return caches.open(ART);}).then(function(cache){return cache.keys();}).then(function(keys){
    port.postMessage({entries:keys.length,hits:hits,network:network,averageMs:network?Math.round(total/network):0});
  }).catch(function(){port.postMessage({error:'Cache Storage is unavailable.'});}));
});
