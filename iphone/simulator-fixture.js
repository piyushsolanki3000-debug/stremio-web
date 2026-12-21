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
  if(['homePanel','homeVertical','homeContinueRail','homeMovieRail','homeGlassColor','homeGlassDark'].includes(page)){
    show('homePanel');
    renderContinue();

    function art(width,height,index,dark){
      var palettes = [['#b12a57','#f59046'],['#395ab6','#30aeae'],['#542693','#d65e9e'],['#127b5e','#b2ab39']];
      var colors = dark?['#141520','#313449']:palettes[index%palettes.length];
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'">'
        +'<rect width="100%" height="100%" fill="'+colors[0]+'"/>'
        +'<path d="M0 '+height+' L'+width+' 0 V'+height+' Z" fill="'+colors[1]+'"/>'
        +'<circle cx="'+(width*.36)+'" cy="'+(height*.35)+'" r="'+(width*.18)+'" fill="#fff" opacity=".24"/></svg>';
      var image=document.createElement('img');
      image.alt='';
      image.src='data:image/svg+xml,'+encodeURIComponent(svg);
      return image;
    }

    var resumeRail=el('continueList'), template=resumeRail.querySelector('.resumeTile');
    if(template){
      for(var j=0;j<5;j++){
        var tile=j===0?template:template.cloneNode(true);
        if(j>0)resumeRail.appendChild(tile);
        var cover=tile.querySelector('.resumeCover'), image=cover && cover.querySelector('img');
        if(image)image.replaceWith(art(240,135,j,false));
      }
    }

    var shelves=el('homeCatalogs');
    shelves.textContent='';
    ['Popular Movies','Top Rated Movies','Popular TV','Top Rated TV'].forEach(function(title,index){
      var shelf=node('div','',shelves);
      shelf.className='homeShelf';
      node('h2',title,shelf);
      var rail=node('div','',shelf);
      rail.className='shelfRow';
      for(var j=0;j<8;j++){
        var card=node('div','',rail);
        card.className='tile';
        card.appendChild(art(108,162,j,index===2));
        node('strong','Fixture '+(j+1),card);
      }
    });

    setTimeout(function(){
      var rails=shelves.querySelectorAll('.shelfRow');
      if(page==='homeContinueRail')resumeRail.scrollLeft=85;
      if(page==='homeMovieRail')rails[0].scrollLeft=76;
      if(page==='homeVertical')window.scrollTo(0,rails[0].getBoundingClientRect().top+window.scrollY+9);
      if(page==='homeGlassColor'||page==='homeGlassDark'){
        var rail=rails[page==='homeGlassColor'?1:2];
        var bounds=rail.getBoundingClientRect();
        window.scrollTo(0,bounds.top+window.scrollY+bounds.height/2-window.innerHeight+62);
      }
    },500);
    return;
  }
  if(page==='detail')detail({id:'tt1234567',name:'Fixture Series',type:'series'});
  else show(page);
};
