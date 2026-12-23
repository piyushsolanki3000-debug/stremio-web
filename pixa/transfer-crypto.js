/* Existing PI format: version || 16-byte salt || 16-byte IV || AES-CBC || HMAC-SHA256. */
function pixaBase64(bytes){
  var chunks=[];
  for(var i=0;i<bytes.length;i+=8192)chunks.push(String.fromCharCode.apply(null,bytes.subarray(i,i+8192)));
  return btoa(chunks.join(''));
}
function pixaBytes(text){
  var binary=atob(text), bytes=new Uint8Array(binary.length);
  for(var i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return bytes;
}
function pixaUTF8(text){return pixaBytes(btoa(unescape(encodeURIComponent(text))));}
function pixaText(bytes){return decodeURIComponent(escape(atob(pixaBase64(bytes))));}
function pixaTransfer(action,input){
  return Promise.resolve().then(function(){
    var subtle=window.crypto&&(crypto.subtle||crypto.webkitSubtle);
    if(!subtle||!subtle.deriveBits)throw new Error('Encrypted transfer requires a secure, WebCrypto-compatible browser.');
    var password=input.password,envelope=input.payload,encrypt=action==='transferEncrypt';
    if(typeof password!=='string'||password.length<12||password.length>256)throw new Error('Enter the original transfer passphrase.');
    var raw,salt,iv;
    if(encrypt){salt=crypto.getRandomValues(new Uint8Array(16));iv=crypto.getRandomValues(new Uint8Array(16));}
    else{
      if(!envelope||envelope.format!=='stremio-lite-pi-transfer'||typeof envelope.data!=='string'||envelope.data.length>1100000)
        throw new Error('Unsupported configuration file.');
      raw=pixaBytes(envelope.data);
      if(raw[0]!==1||raw.length<81||(raw.length-65)%16!==0)throw new Error('Invalid configuration file.');
      salt=raw.subarray(1,17);iv=raw.subarray(17,33);
    }
    return subtle.importKey('raw',pixaUTF8(password),'PBKDF2',false,['deriveBits']).then(function(key){
      return subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:salt,iterations:600000},key,512);
    }).then(function(bits){
      var keys=new Uint8Array(bits);
      var material=Promise.all([
        subtle.importKey('raw',keys.slice(0,32),'AES-CBC',false,[encrypt?'encrypt':'decrypt']),
        subtle.importKey('raw',keys.slice(32),{name:'HMAC',hash:'SHA-256'},false,[encrypt?'sign':'verify'])
      ]);
      keys.fill(0);
      return material;
    }).then(function(keys){
      if(!encrypt)return subtle.verify('HMAC',keys[1],raw.subarray(raw.length-32),raw.subarray(0,raw.length-32))
        .then(function(valid){
          if(!valid)throw new Error('Incorrect password or damaged configuration file.');
          return subtle.decrypt({name:'AES-CBC',iv:iv},keys[0],raw.subarray(33,raw.length-32));
        }).then(function(decoded){return JSON.parse(pixaText(new Uint8Array(decoded)));});
      var plain=pixaUTF8(JSON.stringify(envelope));
      if(plain.length>768*1024)throw new Error('The configuration file is too large.');
      return subtle.encrypt({name:'AES-CBC',iv:iv},keys[0],plain).then(function(cipher){
        var packet=new Uint8Array(33+cipher.byteLength+32);
        packet[0]=1;packet.set(salt,1);packet.set(iv,17);packet.set(new Uint8Array(cipher),33);
        return subtle.sign('HMAC',keys[1],packet.subarray(0,-32)).then(function(tag){
          packet.set(new Uint8Array(tag),packet.length-32);
          return {format:'stremio-lite-pi-transfer',data:pixaBase64(packet)};
        });
      });
    });
  });
}
