window.phoneFixture = function(page){
  auth='fixture';
  addons=[];
  libraryItems=[{_id:'tt1234567',name:'Fixture Series',type:'series',
    state:{video_id:'tt1234567:1:1',timeOffset:42000,duration:120000}}];
  getMeta=function(m,done){done(null,{meta:{name:m.name,type:m.type,description:'A fixture title for verifying the iPhone layout.',
    videos:[{id:'tt1234567:1:1',season:1,episode:1,title:'Pilot'}]}});};
  if(['libraryBefore','libraryAdded','libraryRemoved'].includes(page)){
    var movie={_id:'tt1234569',name:'Fixture Movie',type:'movie',removed:page==='libraryBefore',temp:false,state:{}};
    libraryItems=[movie];
    api=function(path,body,done){
      if(path==='datastorePut')movie=body.changes[0];
      setTimeout(function(){done(null,path==='datastoreGet'?[movie]:{})},0);
    };
    detail({id:movie._id,name:movie.name,type:movie.type});
    if(page==='libraryRemoved')setTimeout(function(){document.querySelector('.libraryIcon')?.click()},350);
    return;
  }
  if(page==='libPanel'||page==='libraryScroll'){
    libraryItems=Array.from({length:page==='libraryScroll'?30:6},function(_,i){return {_id:'tt'+(1234580+i),name:'Fixture Movie '+(i+1),type:'movie',state:{}};});
    phoneRenderLibrary(libraryItems);
    if(page==='libraryScroll'){
      show('libPanel');
      setTimeout(function(){window.scrollTo(0,document.documentElement.scrollHeight);},800);
      return;
    }
  }
  if(page==='detail')detail({id:'tt1234567',name:'Fixture Series',type:'series'});
  else {show(page); if(page==='homePanel')renderContinue();}
};
