const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const html=fs.readFileSync(process.argv[2],'utf8');
const evidenceStart=html.indexOf('function pixaMacVideoEvidence(');
assert.ok(evidenceStart>=0);
const evidenceEnd=html.indexOf('pixaCheck(pixaMP4Setting',evidenceStart);
const context=vm.createContext({});
vm.runInContext(html.slice(evidenceStart,evidenceEnd),context);
const {pixaMacVideoEvidence:evidence,pixaMacPreferComparableEncode:prefer}=context;
function candidate(height,title,videoBitrate,size,format='mp4'){
  return {height,format,videoEvidence:evidence({title,videoBitrate,size})};
}
const first=candidate(1080,'Movie WEB-DL H264',3000000,196);
const moreDetail=candidate(1080,'Movie WEB-DL H264',6000000,150);
const tooLarge=candidate(1080,'Movie WEB-DL H264',0,9000);
const otherCodec=candidate(1080,'Movie WEB-DL HEVC',16000000,1500);
const otherMaster=candidate(1080,'Movie BluRay H264',20000000,1700);
const otherEdition=candidate(1080,'Movie WEB-DL H264 Extended',21000000,1900);
const otherContainer=candidate(1080,'Movie WEB-DL H264',18000000,1500,'mkv');
const otherResolution=candidate(2160,'Movie WEB-DL H264',22000000,2000);
const ranked=[first,tooLarge,otherCodec,otherMaster,otherEdition,otherContainer,otherResolution,moreDetail];
prefer(ranked);
assert.equal(ranked[0],moreDetail);
assert.equal(ranked[1],first);
const unknown=[tooLarge,moreDetail];
prefer(unknown);
assert.equal(unknown[0],tooLarge);
assert.match(html,/if\(pixaMacClarityEnabled\(\)\)pixaMacPreferComparableEncode\(available\)/);
assert.match(html,/videoEvidence:pixaMacVideoEvidence\(st\)/);
console.log('Mac clarity ranks comparable video bitrate within an existing tier and ignores file size.');
