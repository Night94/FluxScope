/* SCP floppy flux decoder. Format reference: Jim Drew, SuperCard Pro Image File Specification v2.5
   https://www.cbmstuff.com/downloads/scp/scp_image_specs.txt */
(function(root){
'use strict';
const BINS=2048;
function parseSCP(buffer,name='capture.scp'){
 const v=new DataView(buffer),size=v.byteLength;
 const str=(o,n)=>String.fromCharCode(...new Uint8Array(buffer,o,n));
 if(size<16||str(0,3)!=='SCP')throw Error('Not a valid SuperCard Pro image (missing SCP signature).');
 const version=v.getUint8(3),diskType=v.getUint8(4),revs=v.getUint8(5),start=v.getUint8(6),end=v.getUint8(7),flags=v.getUint8(8),width=v.getUint8(9)||16,heads=v.getUint8(10),resolution=25*(1+v.getUint8(11));
 if(flags&64)throw Error('Extended SCP hard disk/tape images are not supported.');
 if(width!==16)throw Error('Unsupported flux word width: '+width+' bits (expected 16).');
 if(!revs||end<start||end>167||16+(end+1)*4>size)throw Error('Invalid SCP track range or revolution count.');
 const tracks=new Map(),warnings=[];
 for(let id=start;id<=end;id++){
  const off=v.getUint32(16+4*id,true);if(!off)continue;
  if(off+4+12*revs>size||str(off,3)!=='TRK'){warnings.push('Invalid header at track '+id);continue}
  const actual=v.getUint8(off+3);
  if(actual!==id)warnings.push('Track table/header mismatch at '+id);
  const entries=[];
  for(let n=0;n<revs;n++){
   const p=off+4+12*n,duration=v.getUint32(p,true)*25/resolution,length=v.getUint32(p+4,true),offset=off+v.getUint32(p+8,true);
   if(!duration||offset<off+4+12*revs||offset+length*2>size){entries.push(null);warnings.push('Invalid revolution '+(n+1)+' at track '+id);continue}
   entries.push({duration,length,offset});
  }
  if(entries.some(Boolean))tracks.set(id,{id,cyl:Math.floor(id/2),head:id%2,entries});
 }
 if(!tracks.size)throw Error('No readable floppy tracks were found.');
 let checksum=0;const bytes=new Uint8Array(buffer);for(let i=16;i<size;i++)checksum=(checksum+bytes[i])>>>0;
 const expected=v.getUint32(12,true);const checksumState=expected===0?'Not supplied':checksum===expected?'Verified':'Mismatch';
 if(checksumState==='Mismatch')warnings.push('SCP checksum mismatch — capture may be damaged.');
 return {name,size,version,diskType,revs,flags,heads,resolution,tracks,maxCyl:Math.max(...[...tracks.values()].map(t=>t.cyl)),warnings,checksumState,demo:false,view:v};
}
function summarize(times,intervals,count,period,tickNs){
 const bins=new Uint16Array(BINS),sums=new Float32Array(BINS),hist=new Uint32Array(96);let sum=0,overflow=0;
 for(let i=0;i<count;i++){
  const bin=Math.min(BINS-1,Math.max(0,Math.floor(times[i]/period*BINS))),gap=intervals[i]*tickNs/1000;
  bins[bin]++;sums[bin]+=gap;sum+=gap;
  let h=Math.floor(gap*8);if(h>=96)overflow++;else hist[Math.max(0,h)]++;
 }
 return {times:times.subarray(0,count),intervals:intervals.subarray(0,count),count,period,tickNs,bins,sums,hist,overflow,mean:count?sum/count:0};
}
function decodeTrack(disk,track,rev){
 if(!track||rev<0||rev>=disk.revs)return null;
 if(disk.demo&&typeof sample==='function'&&track.cyl<64){
  const {times,intervals}=sample(track,rev)
  return summarize(times,intervals,times.length,8000000,disk.resolution)
 }
 if(disk.demo)return demoTrack(track,rev,disk.resolution);
 const e=track.entries[rev];if(!e)return null;
 // Flux intervals are continuous across index boundaries. Carry the elapsed
 // time and any 16-bit overflow words across stored revolutions.
 let elapsed=0,base=0,overflow=0,begin=0;
 for(let r=0;r<rev;r++){
  const prev=track.entries[r];if(!prev){elapsed=0;base=0;overflow=0;begin=r+1;continue}
  for(let i=0;i<prev.length;i++){const word=disk.view.getUint16(prev.offset+i*2,false);if(!word){overflow+=65536;continue}elapsed+=overflow+word;overflow=0}
  base+=prev.duration;
 }
 let times=new Float64Array(e.length),intervals=new Float64Array(e.length),count=0;
 for(let i=0;i<e.length;i++){
  const word=disk.view.getUint16(e.offset+i*2,false);if(!word){overflow+=65536;continue}
  const gap=overflow+word;elapsed+=gap;overflow=0;const position=elapsed-base;
  if(position>=0&&position<e.duration){times[count]=position;intervals[count]=gap;count++}
 }
 return summarize(times,intervals,count,e.duration,disk.resolution);
}
function demoDisk(){
 const tracks=new Map();for(let c=0;c<80;c++)for(let h=0;h<2;h++){let id=c*2+h;tracks.set(id,{id,cyl:c,head:h})}
 return {name:'Demo disk.scp',size:0,revs:3,flags:1,resolution:25,tracks,maxCyl:79,warnings:[],checksumState:'Synthetic',demo:true};
}
function demoTrack(track,rev,tickNs){
 // Deterministic illustrative flux. Not a real encoded disk.
 const period=6666667,intervals=new Float64Array(60000),times=new Float64Array(60000);
 let seed=(track.id+1)*287123+rev*3979;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 let t=0,n=0;
 while(t<period&&n<times.length){
  const frac=t/period,sector=(frac*15)%1;
  const x=rand();let gap=sector<.035?80:sector<.065?160:(x<.42?80:x<.79?120:160);
  if((track.cyl>39&&track.cyl<45&&frac>.27&&frac<.355)||(track.cyl>63&&frac>.71&&frac<.74))gap=250+Math.round(rand()*300);
  if(track.cyl%8===0&&sector>.85)gap=160;
  gap+=Math.round((rand()-.5)*6);t+=gap;
  if(t>=period)break;times[n]=t;intervals[n++]=gap;
 }
 return summarize(times,intervals,n,period,tickNs);
}
function lowerBound(a,target){let l=0,h=a.length;while(l<h){let m=(l+h)>>>1;if(a[m]<target)l=m+1;else h=m}return l}
function nearest(a,target){const i=lowerBound(a,target);return i<=0?0:i>=a.length?a.length-1:target-a[i-1]<=a[i]-target?i-1:i}
const api={parseSCP,decodeTrack,demoDisk,lowerBound,nearest,BINS};
if(typeof module!=='undefined')module.exports=api;else root.SCP=api;
})(globalThis);
