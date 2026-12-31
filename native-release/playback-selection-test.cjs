const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const priority=fs.readFileSync(require.resolve('./pixa-source-priority.js'),'utf8');
const tier=vm.runInNewContext(priority.split('var pixaMP4Setting')[0]+'\npixaSourceTier');
const sources=[
  {format:'mkv',height:1080},{format:'mp4',height:720},{format:'mkv',height:720},
  {format:'mp4',height:0},{format:'mp4',height:1080},{format:'mp4',height:2160}
];
const ranked=sources.filter(source=>tier(source,'ipad')>=0)
  .sort((left,right)=>tier(left,'ipad')-tier(right,'ipad'));
assert.deepEqual(ranked.map(({format,height})=>format+height),
  ['mp41080','mp4720','mp40','mkv1080','mkv720']);
assert.equal(tier({format:'mp4',height:2160},'mac'),0);

const subtitles=fs.readFileSync(require.resolve('../pi/subtitles.js'),'utf8');
const rank=vm.runInNewContext(subtitles.slice(subtitles.indexOf('function piReleaseFingerprint'),
  subtitles.indexOf('function piAddSubtitleOption'))+'\npiSubtitleRows');
const source={url:'https://fixture.invalid/Show.S10E02.1080p.WEB-DL-Group.mp4'};
const query={languages:'en',season_number:10,episode_number:2};
function subtitle(id,release,extra={}){
  return {attributes:{language:'en',release,files:[{file_id:id}],...extra}};
}
const rows=rank({data:[
  subtitle(1,'Show.S10E02.1080p.BluRay-Other',{download_count:3000}),
  subtitle(2,'Show',{files:[{file_id:2,file_name:'Show.S10E02.1080p.WEB-DL-Group.srt'}]}),
  subtitle(3,'Show.S10E03.1080p.WEB-DL-Group')
]},source,query);
assert.equal(rows.length,2);
assert.equal(rows[0].id,2);
assert.equal(rows[0].strong,true);
assert.equal(rank(null,source,query).length,0);
console.log('iPad MP4/MKV order, Mac 4K, exact subtitle filename and wrong-episode rejection passed.');

if(process.argv[2]){
  const platform=process.env.PLATFORM||'ipad';
  const html=fs.readFileSync(process.argv[2],'utf8');
  const start=html.indexOf('function attempt(){if(!autoCancelled&&autoCount');
  assert.ok(start>=0);
  const end=html.indexOf('var more=node(',start);
  const attempt=html.slice(start,end);
  const sourceStart=html.indexOf('function nativeSource(st)');
  const sourceEnd=html.indexOf('function nativeSourceRank',sourceStart);
  const classify=vm.runInNewContext(html.slice(sourceStart,sourceEnd)+'\nnativeSource');
  const cropped=classify({url:'https://fixture.invalid/opaque',filename:'Example.mp4',title:'1920x800'});
  assert.equal(cropped.format,'mp4');
  assert.equal(cropped.height,1080);
  assert.equal(classify({url:'https://fixture.invalid/opaque',mimeType:'video/mp4',title:'720p'}).format,'mp4');
  assert.equal(classify({url:'https://fixture.invalid/example%2Emp4?test=1'}).format,'mp4');
  const selected=[];
  const fixture={
    pending:1,autoCount:0,autoCancelled:false,nativeSaverEnabled:false,
    autoRec:null,playingRecord:null,nativeUIKitOnline:false,d:{contains:()=>true},batch:{},
    el:()=>({checked:true}),setTimeout:()=>0,pixaClarityEnabled:()=>false,localStorage:{getItem:()=>null},pixaSourceStatus:{textContent:''}
  };
  fixture.autoChoices=[{format:'mkv',height:1080,score:1000,start:()=>selected.push('mkv')}];
  vm.createContext(fixture);
  vm.runInContext(html.slice(html.indexOf('function pixaMP4First()'),html.indexOf('var pixaMP4Setting'))+attempt+'\nattempt();',fixture);
  assert.equal(fixture.autoWaiting,true);
  assert.deepEqual(selected,[]);
  fixture.autoChoices.push({format:'mp4',height:720,score:1,start:()=>selected.push('mp4')});
  fixture.pending=0;
  vm.runInContext('attempt();',fixture);
  assert.deepEqual(selected,['mp4']);
  assert.match(fixture.pixaSourceStatus.textContent,/MP4 720p.*1 eligible MP4/);
  vm.runInContext('attempt();',fixture);
  assert.deepEqual(selected,['mp4','mkv']);
  fixture.localStorage.getItem=()=> 'false';
  assert.equal(vm.runInContext('pixaMP4First()',fixture),false);
  console.log('Generated '+platform+' Smart Auto waits for the MP4 provider and keeps MKV as fallback.');
}
