(function(){
  var launch=document.getElementById('pixa-launch');
  function dismiss(){if(launch)launch.hidden=true;}
  if(document.readyState==='complete')dismiss();
  else window.addEventListener('load',dismiss);
  setTimeout(dismiss,2200);
  if(!('serviceWorker' in navigator)||!window.isSecureContext)return;
  navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(function(){});
})();
