var pixaTags=(function(){
  var cache=Object.create(null), pending=Object.create(null);
  function valid(tag){return tag&&Number(tag.id)>0&&typeof tag.name==='string'&&tag.name.trim();}
  function trending(paths,done){
    var key=JSON.stringify(paths), entry=cache[key];
    if(entry&&Date.now()-entry.at<6*3600000){done(entry.rows);return;}
    if(pending[key]){pending[key].push(done);return;}
    if(!tmdbKey()||!paths.length){done([]);return;}
    pending[key]=[done];
    var tags=Object.create(null), remaining=paths.length;
    function finish(){
      if(--remaining)return;
      var rows=Object.keys(tags).map(function(id){return tags[id];}).sort(function(a,b){
        return b.score-a.score||a.name.localeCompare(b.name);
      }).slice(0,24);
      var listeners=pending[key];delete pending[key];
      if(rows.length){
        if(Object.keys(cache).length>=24)delete cache[Object.keys(cache)[0]];
        cache[key]={at:Date.now(),rows:rows};
      }
      listeners.forEach(function(listener){listener(rows.length?rows:entry&&entry.rows||[]);});
    }
    paths.forEach(function(spec){
      piCollectionFetch(spec.path,function(error,data){
        if(error||!data||!Array.isArray(data.results)){finish();return;}
        var sample=data.results.filter(function(row){return row.id&&!row.adult;}).slice(0,6);
        function keywords(rows){
          rows=rows.slice(0,4);
          var waiting=rows.length;
          if(!waiting){finish();return;}
          rows.forEach(function(row,index){
            tmdb(spec.kind+'/'+row.id+'/keywords',function(error,data){
              if(!error&&data){
                var seen=Object.create(null);
                (data.keywords||data.results||[]).filter(valid).forEach(function(tag){
                  if(seen[tag.id])return;
                  seen[tag.id]=true;
                  if(!tags[tag.id])tags[tag.id]={id:tag.id,name:tag.name,score:0};
                  tags[tag.id].score+=1+(4-index)*0.15;
                });
              }
              if(!--waiting)finish();
            });
          });
        }
        if(spec.provider)pixaIncludedTitles(sample,spec.kind,spec.region,spec.provider,keywords,function(){return true;});
        else keywords(sample);
      });
    });
  }
  function search(query,done){
    query=query.trim().replace(/\s+(movies?|films?|tv shows?|series)$/i,'').trim();
    if(query.length<2){done(null,[]);return;}
    var terms=[query];
    if(/\bgospel\b/i.test(query))terms.push('christian film','christianity','faith');
    var remaining=terms.length, failures=0, results=[];
    terms.forEach(function(term,index){
      piMacRequestSearch('search/keyword?query='+encodeURIComponent(term),1,function(error,data){
        if(error)failures++;
        results[index]=data&&Array.isArray(data.results)?data.results.filter(valid):[];
        if(--remaining)return;
        var seen=Object.create(null);
        var rows=[].concat.apply([],results).filter(function(tag){
          if(seen[tag.id])return false;seen[tag.id]=true;return true;
        }).slice(0,24);
        done(failures===terms.length?new Error('Tags are unavailable.'):null,rows);
      });
    });
  }
  function globalPaths(kinds){
    return kinds.map(function(kind){return {kind:kind,path:'trending/'+kind+'/week'};});
  }
  function rail(parent,label){
    var result=node('div','',parent);result.className='pixaTagRail';result.tabIndex=0;
    result.setAttribute('role','group');result.setAttribute('aria-label',label);
    return result;
  }
  function chips(parent,rows,choose){
    rows.forEach(function(tag){
      var button=piButton(parent,tag.name,function(){choose(tag,button);});
      button.className='pixaTagChip';
    });
  }
  function home(kinds,choose){
    if(!piDiscoverPanel.querySelector('.pixaCollectionControls')){
      var controls=node('div','',piDiscoverPanel);controls.className='pixaCollectionControls';
      piDiscoverPanel.insertBefore(controls,piCollectionLabel);controls.appendChild(piCollectionLabel);
      var label=node('label','Tags',controls), select=node('select','',label);
      select.className='piCollectionSelect';select.id='pixaTagSelect';
    }
    var select=el('pixaTagSelect');
    function update(rows){
      select.textContent='';
      node('option','Choose a tag',select).value='';
      rows.forEach(function(tag){node('option',tag.name,select).value=String(tag.id);});
      node('option','Search tags…',select).value='search';
      select.onchange=function(){
        var value=select.value;select.value='';
        if(value==='search'){
          el('homeSearchToggle').click();
          var tags=el('pixaGlobalTags');
          if(tags)tags.scrollIntoView({block:'nearest'});
          return;
        }
        var tag=rows.filter(function(item){return String(item.id)===value;})[0];
        if(tag)choose(tag);
      };
    }
    update([]);
    var run=select.pixaTagRun=(select.pixaTagRun||0)+1;
    trending(globalPaths(kinds),function(rows){
      if(run!==select.pixaTagRun)return;
      var features=pixaExperience.profile().features;
      var ranked=rows.slice().sort(function(a,b){
        function score(tag){return tag.score+Math.min(2,features.get('keyword:'+tag.id)||0);}
        return score(b)-score(a);
      });
      update(ranked);
    });
  }
  return {trending:trending,search:search,globalPaths:globalPaths,rail:rail,chips:chips,home:home};
})();
