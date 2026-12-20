window.phoneFixture = function(page){
  auth='fixture';
  addons=[];
  libraryItems=[{_id:'tt1234567',name:'Fixture Series',type:'series',
    state:{video_id:'tt1234567:1:1',timeOffset:42000,duration:120000}}];
  getMeta=function(m,done){done(null,{meta:{name:m.name,type:m.type,description:'A fixture title for verifying the iPhone layout.',
    videos:[{id:'tt1234567:1:1',season:1,episode:1,title:'Pilot'}]}});};
  if(page==='detail')detail({id:'tt1234567',name:'Fixture Series',type:'series'});
  else {show(page); if(page==='homePanel')renderContinue();}
};
