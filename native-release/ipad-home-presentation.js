// Compact models of materialised Home shelves, separate from authoritative activity.
var pixaHomePresentation=(function(){
  var key='pixaIPadHomePresentationV1:'+piProfile;
  var valid={}, root=null, signature=null, previous=null, observer=null, timer=0, counts={};
  var stats={readMs:0,seeded:0,firstCardMs:null,buildMs:0};
  var began=performance.now(), stored={};
  try{stored=JSON.parse(localStorage.getItem(key)||'{}');}catch(error){}
  if(stored.version===1&&Array.isArray(stored.variants)){
    stored.variants.slice(0,3).forEach(function(variant){
      if(variant&&typeof variant.key==='string'&&Array.isArray(variant.shelves)&&variant.shelves.length<=64)
        valid[variant.key]=variant;
    });
  }
  stats.readMs=performance.now()-began;
  function compact(title){
    var copy={};
    ['id','name','type','poster','backdrop','piExplanation','piOriginalLanguage','piDate','genres'].forEach(function(field){
      if(title[field]!=null)copy[field]=title[field];
    });
    return copy;
  }
  function save(){
    clearTimeout(timer);timer=0;
    if(!root||!root.isConnected||!signature)return;
    var all=root.querySelectorAll('.shelfRow');
    var shelves=[];
    Array.prototype.forEach.call(all,function(rail){
      if(!rail.pixaSnapshotKey||shelves.length>=64)return;
      var titles=[];
      Array.prototype.forEach.call(rail.children,function(card){
        if(card.pixaMediaModel&&titles.length<18)titles.push(card.pixaMediaModel);
      });
      if(titles.length)shelves.push({id:rail.pixaSnapshotKey,titles:titles});
    });
    if(!shelves.length)return;
    // Keep shelves which were loaded before but have not hydrated in this visit.
    if(previous)previous.shelves.forEach(function(shelf){
      if(shelves.length<64&&!shelves.some(function(current){return current.id===shelf.id;}))shelves.push(shelf);
    });
    var ready={key:signature,at:Date.now(),shelves:shelves};
    valid[signature]=ready;
    var variants=Object.keys(valid).map(function(name){return valid[name];})
      .sort(function(a,b){return b.at-a.at;}).slice(0,3);
    var json=JSON.stringify({version:1,variants:variants});
    if(json.length>650000)json=JSON.stringify({version:1,variants:[ready]});
    if(json.length<=650000)try{localStorage.setItem(key,json);}catch(error){}
  }
  function changed(){
    if(!timer)timer=setTimeout(save,450);
  }
  function hasSnapshot(mode,policy){
    var snapshot=valid[JSON.stringify([mode,policy])];
    return !!(snapshot&&snapshot.shelves.some(function(shelf){
      return Array.isArray(shelf.titles)&&shelf.titles.some(function(title){
        return title&&piIdentifier(title.id)&&typeof title.name==='string';
      });
    }));
  }
  function begin(fragment,mode,policy){
    if(observer)observer.disconnect();
    if(timer)save();
    root=fragment;signature=JSON.stringify([mode,policy]);previous=valid[signature];counts=Object.create(null);
    if(window.MutationObserver){
      observer=new MutationObserver(changed);
      observer.observe(fragment,{childList:true,subtree:true});
    }
  }
  var makeRail=piRail;
  piRail=function(parent,title){
    var rail=makeRail(parent,title);
    if(!root||!root.contains(rail)||title==='Watch History'||title==='Picks of the Day')return rail;
    var count=counts[title]||0;counts[title]=count+1;
    rail.pixaSnapshotKey=title+'|'+count;
    var entry=previous&&previous.shelves.filter(function(shelf){return shelf.id===rail.pixaSnapshotKey;})[0];
    if(entry&&Array.isArray(entry.titles)){
      entry.titles.slice(0,18).forEach(function(model){
        if(!model||!piIdentifier(model.id)||typeof model.name!=='string')return;
        piCard(rail,model);stats.seeded++;
      });
    }
    return rail;
  };
  var makeCard=piCard;
  piCard=function(rail,title,mode){
    if(!rail.pixaSnapshotKey||!title.id)return makeCard(rail,title,mode);
    var cards=rail.pixaModelIndex||(rail.pixaModelIndex=Object.create(null)), current=cards[title.id];
    if(current&&current.parentNode===rail&&current.pixaMediaModel.poster===title.poster&&
      current.pixaMediaModel.name===title.name)return current;
    if(current&&current.parentNode===rail)current.remove();
    var card=makeCard(rail,title,mode);
    card.pixaMediaModel=compact(title);cards[title.id]=card;
    if(stats.firstCardMs===null)stats.firstCardMs=performance.now();
    return card;
  };
  window.addEventListener('pagehide',function(){if(timer)save();});
  document.addEventListener('visibilitychange',function(){if(document.hidden&&timer)save();});
  return {begin:begin,hasSnapshot:hasSnapshot,built:function(ms){stats.buildMs=ms;},stats:function(){return Object.assign({},stats);}};
})();
