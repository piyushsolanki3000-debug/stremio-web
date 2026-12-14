(function(){var X=window.XMLHttpRequest,p={},n=0;window.__nativeReply=function(id,status,raw,error){var x=p[id];if(!x)return;delete p[id];
if(status===200&&x.url==='https://api.strem.io/api/datastoreGet'){
  try{var data=JSON.parse(raw);data.result=window.labLibrary.get(JSON.parse(x.body),data.result);raw=JSON.stringify(data)}catch(e){}
}
x.status=status;x.responseText=raw;x.readyState=4;if(error){if(x.onerror)x.onerror();}else if(x.onload)x.onload();};function W(){this.real=new X();}W.prototype.open=function(m,u,a){this.native=(m==='POST'&&/^https:\/\/api\.strem\.io\/api\//.test(u))||
  (/^(GET|POST)$/.test(m)&&/^https:\/\/api\.trakt\.tv\//.test(u));this.url=u;this.method=m;this.headers={};if(!this.native)this.real.open(m,u,a);};W.prototype.setRequestHeader=function(k,v){if(this.native)this.headers[k]=v;else this.real.setRequestHeader(k,v);};W.prototype.send=function(b){var x=this;if(this.native){
  x.body=b;
  if(x.url==='https://api.strem.io/api/datastorePut'){
    setTimeout(function(){
      try {
        if(!window.labLibrary.put(JSON.parse(b)))throw Error('Unsupported local library write');
        x.status=200;x.responseText='{"result":true}';x.readyState=4;if(x.onload)x.onload();
      }catch(e){if(x.onerror)x.onerror()}
    },0);
    return;
  }
  var id=String(++n);p[id]=x;window.webkit.messageHandlers.stremioAPI.postMessage({id:id,url:this.url,method:this.method,headers:this.headers,body:b});return;}var r=this.real;['onload','onerror','ontimeout','onreadystatechange','onprogress','onabort'].forEach(function(k){r[k]=function(e){if(x[k])x[k](e);};});r.timeout=this.timeout||0;if(this.responseType)r.responseType=this.responseType;r.send(b);};W.prototype.abort=function(){this.real.abort();};['status','responseText','readyState','response','statusText'].forEach(function(k){Object.defineProperty(W.prototype,k,{get:function(){return this.native?this['_'+k]:this.real[k];},set:function(v){this['_'+k]=v;}});});W.prototype.getResponseHeader=function(k){return this.native?null:this.real.getResponseHeader(k);};W.prototype.getAllResponseHeaders=function(){return this.native?'':this.real.getAllResponseHeaders();};window.XMLHttpRequest=W;})();
