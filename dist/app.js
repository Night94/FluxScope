'use strict';
const $=id=>document.getElementById(id),{parseSCP,decodeTrack,demoDisk,lowerBound,nearest,BINS}=SCP;
const TAU=2*Math.PI,clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),fmt=x=>Number(x).toLocaleString('en-US'),pad=x=>String(x).padStart(2,'0'),angle=(x,y)=>(Math.atan2(x,-y)+TAU)%TAU;
const canvas=$('map'),ctx=canvas.getContext('2d',{alpha:false}),wave=$('wave'),hist=$('hist');
let disk,head=0,rev=0,cyl=0,selected=0,decoded=new Map(),mode='interval',zoom=1,panX=0,panY=0,frame=0,token=0,drag=null,windowUs=100,focusTime=0,hover=null,renderW=0,renderH=0;
const inner=.35,outer=.91;
const put=(id,value)=>{$(id).textContent=value};
function layout(){let w=canvas.clientWidth,h=canvas.clientHeight,base=Math.min(w,h)*.45;return {w,h,cx:w/2+panX,cy:h/2+panY,scale:base*zoom,step:(outer-inner)/(disk.maxCyl+1)}}
function radius(c){return outer-(c+.5)*(outer-inner)/(disk.maxCyl+1)}
function posToWorld(x,y){const L=layout();return {r:Math.hypot(x-L.cx,y-L.cy)/L.scale,a:angle(x-L.cx,y-L.cy)/TAU,L}}
function trackAt(r){return Math.floor((outer-r)/((outer-inner)/(disk.maxCyl+1)))}
function pointAt(c,a,z=layout()){let r=radius(c)*z.scale;return [z.cx+Math.sin(a*TAU)*r,z.cy-Math.cos(a*TAU)*r]}
function styleColor(gap){if(mode==='mono')return [96,228,207];if(mode==='density')return palette(clamp(1-gap/8,0,1));return palette(clamp((gap-1.5)/6.5,0,1))}
const colors=[[67,139,220],[85,226,201],[239,195,106],[250,136,114]];
function palette(t){const v=clamp(t,0,1)*3,i=Math.min(2,Math.floor(v)),f=v-i;return colors[i].map((c,k)=>Math.round(c+(colors[i+1][k]-c)*f))}
const rgb=a=>'rgb('+a.join(',')+')';
function adaptiveCanvas(c){const w=Math.max(1,Math.round(c.clientWidth)),h=Math.max(1,Math.round(c.clientHeight));if(c.width!==w||c.height!==h){c.width=w;c.height=h}return [w,h]}
function renderSoon(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;renderMap()})}
function renderMap(){
 if(!disk)return;const [w,h]=adaptiveCanvas(canvas),L=layout(),{cx,cy,scale,step}=L;
 put('zoomVal',zoom>=100?Math.round(zoom)+'×':zoom.toFixed(2)+'×');
 const issues=mode==='issues',gray=mode==='gray'||issues,exact=!gray&&zoom>=14;$('guide').style.display=zoom>4?'none':'';put('lod',exact?'INDIVIDUAL FLUX MARKS':'DENSITY OVERVIEW');
 if(gray)put('lod',issues?'BYTE EVIDENCE · ALL REVOLUTIONS':'GRAYSCALE · SECTOR PAYLOADS');
 ctx.fillStyle='#0b1218';ctx.fillRect(0,0,w,h);
 // Background: grid and index-referenced floppy platter.
 ctx.strokeStyle='#13212b';ctx.lineWidth=1;
 for(let x=w%40/2;x<w;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke()}
 for(let y=h%40/2;y<h;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}
 function circle(r,fill,stroke){if(!Number.isFinite(r)||r<=0)return;ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}}
 // Overview is a raster sampled from the recorded intervals, not a static image.
 if(!exact){
  const img=ctx.getImageData(0,0,w,h),d=img.data;
  const minX=Math.max(0,Math.floor(cx-scale)),maxX=Math.min(w,Math.ceil(cx+scale)),minY=Math.max(0,Math.floor(cy-scale)),maxY=Math.min(h,Math.ceil(cy+scale));
  const byCyl=[],payloads=[];
  for(let c=0;c<=disk.maxCyl;c++){
   byCyl[c]=decoded.get(c);
   if(gray)payloads[c]=issues?ProblemMap.prepare(byCyl[c]):GrayMap.track(byCyl[c]?.m);
  }
  for(let y=minY;y<maxY;y++){const py=(y+.5-cy)/scale;for(let x=minX;x<maxX;x++){
   const px=(x+.5-cx)/scale,r=Math.hypot(px,py);if(r>1||r<.115)continue;
   let R=25,G=34,B=40;
   if(r>.935){R=47;G=57;B=61}else if(r<inner||r>outer){R=30;G=38;B=42}
   else {const t=(outer-r)/step,c=Math.floor(t),q=byCyl[c];if(q){const frac=(Math.atan2(px,-py)+TAU)%TAU/TAU,b=Math.floor(frac*BINS),count=q.bins[b];
       if(issues){
        const color=ProblemMap.sample(payloads[c],frac*q.period);
        R=color[0];G=color[1];B=color[2];
       }else if(gray){
        const value=GrayMap.sample(payloads[c],frac*q.period,q.period/(TAU*r*scale));
        if(value===null){R=25;G=45;B=60}
        else R=G=B=value;
       }else if(count){const gap=q.sums[b]/count;let col=mode==='quality'&&q.quality?palette(clamp(q.quality[b]/count*3,0,1)):mode==='density'?palette(clamp(count/(q.count/BINS||1)/2,0,1)):styleColor(gap);
        const fade=clamp(Math.sqrt(count/Math.max(1,q.count/BINS))*.82,.32,1);R=col[0]*fade;G=col[1]*fade;B=col[2]*fade;
       }else{R=13;G=25;B=30}
     }else{R=36;G=41;B=45}
     if(!gray&&$('grid').checked&&(t-Math.floor(t))<.16&&step*scale>1.15){R*=.56;G*=.56;B*=.56}
   }
   const i=(y*w+x)*4;d[i]=R;d[i+1]=G;d[i+2]=B;d[i+3]=255;
  }}
  ctx.putImageData(img,0,0);
 }else{
  circle(scale,'#222b30','#45616a');circle(outer*scale,'#101b21');circle(inner*scale,'#222b30');circle(.115*scale,'#0b1218');
  const distances=[[0,0],[w,0],[0,h],[w,h]].map(([x,y])=>Math.hypot(x-cx,y-cy));
  const minR=Math.hypot(clamp(cx,0,w)-cx,clamp(cy,0,h)-cy),maxR=Math.max(...distances);
  const centerAngle=angle(w/2-cx,h/2-cy);
  const inside=cx>=0&&cx<=w&&cy>=0&&cy<=h;
  let half=inside?Math.PI:0;
  if(!inside){for(const [x,y] of [[0,0],[w,0],[0,h],[w,h]]){let a=angle(x-cx,y-cy);half=Math.max(half,Math.abs(((a-centerAngle+3*Math.PI)%TAU)-Math.PI))}half=Math.min(Math.PI,half+2/scale)}
  const start=(centerAngle-half)/TAU,end=(centerAngle+half)/TAU;
  for(let c=0;c<=disk.maxCyl;c++){
   const r=radius(c)*scale,band=step*scale;if(r+band<minR||r-band>maxR)continue;
   if($('grid').checked){ctx.beginPath();ctx.arc(cx,cy,r+band/2,0,TAU);ctx.strokeStyle='#2e454d';ctx.lineWidth=.8;ctx.stroke()}
   const q=decoded.get(c);if(!q)continue;
   const halfBand=Math.min(110,band*.43),groups=[[],[],[],[],[],[],[],[]];
   for(let wrap=-1;wrap<=1;wrap++){
    const lo=clamp(start+wrap,0,1),hi=clamp(end+wrap,0,1);if(hi<=lo)continue;
    const from=lowerBound(q.times,lo*q.period),to=lowerBound(q.times,hi*q.period);
    for(let i=from;i<to;i++){
     const a=q.times[i]/q.period*TAU,s=Math.sin(a),co=-Math.cos(a),gap=q.intervals[i]*q.tickNs/1000;
     const col=mode==='quality'&&q.m?.ideal?clamp(Math.floor(Math.abs(q.times[i]-q.m.ideal[i])/q.m.nominal*21),0,7):mode==='mono'?3:mode==='density'?clamp(Math.floor(q.bins[Math.min(BINS-1,Math.floor(q.times[i]/q.period*BINS))]/(q.count/BINS||1)*3.5),0,7):clamp(Math.floor((gap-1.5)/6.5*7),0,7);
     groups[col].push(cx+s*(r-halfBand),cy+co*(r-halfBand),cx+s*(r+halfBand),cy+co*(r+halfBand));
    }
   }
   for(let g=0;g<groups.length;g++){const p=groups[g];if(!p.length)continue;ctx.beginPath();for(let i=0;i<p.length;i+=4){ctx.moveTo(p[i],p[i+1]);ctx.lineTo(p[i+2],p[i+3])}ctx.strokeStyle=mode==='mono'?'#60e4cf':rgb(palette(g/7));ctx.lineWidth=zoom>500?1.5:.8;ctx.stroke()}
  }
 }
 if(!gray)drawLayers(L);
 // Physical hub, boundaries and index guide.
 ctx.lineWidth=1;circle(scale,null,'#4a5f68');circle(.935*scale,null,'#3b4c53');circle(.115*scale,'#0b1218','#51646a');
 if(zoom<4){
  circle(.15*scale,null,'#364b53');circle(.2*scale,null,'#344850');ctx.fillStyle='#8fa5ad';ctx.textAlign='center';ctx.font='600 12px ui-monospace,monospace';ctx.fillText('SIDE '+head,cx,cy+4);
  if(scale>100){ctx.fillStyle='#849ba5';ctx.font='10px ui-monospace,monospace';ctx.fillText('0',cx+scale*.9,cy-8);ctx.fillText(String(disk.maxCyl),cx+scale*.35,cy-8)}
 }
 if($('indexMark').checked){ctx.strokeStyle='#d8dabc';ctx.lineWidth=1.2;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(cx,cy-inner*scale);ctx.lineTo(cx,cy-outer*scale);ctx.stroke();ctx.setLineDash([]);if(zoom<2.5){ctx.fillStyle='#c8d7d8';ctx.textAlign='center';ctx.font='11px ui-monospace,monospace';ctx.fillText(disk.flags&1?'INDEX 0°':'ORIGIN 0°',cx,cy-scale*1.035)}}
 // Selection ring and exact event crosshair.
 const sel=decoded.get(cyl);
 if(sel){const r=radius(cyl)*scale;ctx.strokeStyle='#c7e7dc';ctx.globalAlpha=.65;ctx.lineWidth=zoom<14?1:1.5;circle(r,null,'#a9e8db');ctx.globalAlpha=1;
  if(sel.count){const a=sel.times[clamp(selected,0,sel.count-1)]/sel.period,[x,y]=pointAt(cyl,a,L);if(x>=-15&&x<=w+15&&y>=-15&&y<=h+15){ctx.strokeStyle='#ffd278';ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(x,y,6,0,TAU);ctx.moveTo(x-11,y);ctx.lineTo(x-7,y);ctx.moveTo(x+7,y);ctx.lineTo(x+11,y);ctx.moveTo(x,y-11);ctx.lineTo(x,y-7);ctx.moveTo(x,y+7);ctx.lineTo(x,y+11);ctx.stroke()}}
 }
 if(issues)ProblemMap.markers(L);
 if(zoom<1.6){ctx.fillStyle='#87a1aa';ctx.font='11px ui-monospace,monospace';ctx.textAlign='center';ctx.fillText('90°',cx+scale*1.045,cy+4);ctx.fillText('180°',cx,cy+scale*1.04);ctx.fillText('270°',cx-scale*1.045,cy+4)}
}
function fit(){zoom=1;panX=panY=0;renderSoon()}
function zoomAt(factor,x,y){const l=layout(),next=clamp(zoom*factor,.45,100000),ratio=next/zoom;panX=x-(x-l.cx)*ratio-l.w/2;panY=y-(y-l.cy)*ratio-l.h/2;zoom=next;renderSoon()}
function focusSelected(){const q=decoded.get(cyl);if(!q?.count)return;const L=layout(),a=q.times[selected]/q.period*TAU;zoom=5000;const scale=Math.min(L.w,L.h)*.45*zoom,r=radius(cyl)*scale;panX=-Math.sin(a)*r;panY=Math.cos(a)*r;renderSoon()}
function mousePos(e,el=canvas){const b=el.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]}
function selectAt(c,a){if(!decoded.has(c))return;cyl=c;const q=decoded.get(c);cursor=a*q.period;selected=q.count?nearest(q.times,a*q.period):0;focusTime=cursor;updateInspector(true);renderSoon()}
function setSelected(i,center=true){const q=decoded.get(cyl);if(!q?.count)return;cursor=null;selected=clamp(i,0,q.count-1);if(center)focusTime=q.times[selected];updateInspector(false);renderSoon()}
function selectCylinder(c){if(!decoded.has(c))return;const prev=decoded.get(cyl);let a=prev?.count?prev.times[selected]/prev.period:0;selectAt(c,a)}
canvas.addEventListener('wheel',e=>{e.preventDefault();const [x,y]=mousePos(e);zoomAt(Math.exp(-clamp(e.deltaY,-300,300)*.006),x,y)},{passive:false});
canvas.addEventListener('pointerdown',e=>{const [x,y]=mousePos(e);drag={x,y,px:panX,py:panY,moved:false};canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{const [x,y]=mousePos(e);if(drag){if(Math.hypot(x-drag.x,y-drag.y)>3)drag.moved=true;if(drag.moved){panX=drag.px+x-drag.x;panY=drag.py+y-drag.y;renderSoon()}}
 const p=posToWorld(x,y),c=trackAt(p.r),q=decoded.get(c);put('mapPosition',q?'C'+pad(c)+' H'+head+' · '+(p.a*360).toFixed(3)+'° · '+(q.period*q.tickNs*p.a/1e6).toFixed(4)+' ms':'Position the cursor over a track')});
canvas.addEventListener('pointerup',e=>{if(drag&&!drag.moved){const [x,y]=mousePos(e),p=posToWorld(x,y);const hit=mode==='issues'&&ProblemMap.snap(p);if(hit)selectAt(...hit);else selectAt(trackAt(p.r),p.a)}drag=null});
canvas.addEventListener('pointercancel',()=>{drag=null});
canvas.addEventListener('dblclick',e=>{const [x,y]=mousePos(e);zoomAt(3,x,y)});
$('zoomIn').onclick=()=>zoomAt(2,canvas.clientWidth/2,canvas.clientHeight/2);$('zoomOut').onclick=()=>zoomAt(.5,canvas.clientWidth/2,canvas.clientHeight/2);$('fit').onclick=fit;$('focusTrack').onclick=focusSelected;
function waveRange(q){const span=windowUs*1000/q.tickNs,start=clamp(focusTime-span/2,0,Math.max(0,q.period-span));return {start,end:Math.min(q.period,start+span)}}
function renderWave(){drawTimeline()}
function renderHist(){
 const [w,h]=adaptiveCanvas(hist),k=hist.getContext('2d'),q=decoded.get(cyl);k.fillStyle='#0b1319';k.fillRect(0,0,w,h);if(!q)return;
 const max=Math.max(1,...q.hist);for(let i=0;i<q.hist.length;i++){const bar=q.hist[i]/max*(h-10);if(bar>0){k.fillStyle=rgb(styleColor(i/8));k.fillRect(i*w/96,h-bar-3,Math.max(1,w/96-.3),bar)}}
 put('histNote',q.overflow?fmt(q.overflow)+' intervals ≥ 12 µs are outside the plot.':'Measured interval distribution on this track.');
}
function updateInspector(full=true){
 const q=decoded.get(cyl);put('selTrack',pad(cyl));put('selSide','Side '+head);put('waveTitle','Cylinder '+cyl+' · Side '+head);$('trackSelect').value=String(cyl);
 put('scpTrack',disk.tracks.has(cyl*2+head)?cyl*2+head:'—');
 if(q){put('period',(q.period*q.tickNs/1e6).toFixed(4)+' ms');put('rpm',(6e10/(q.period*q.tickNs)).toFixed(2));put('transitionCount',fmt(q.count));put('mean',q.count?q.mean.toFixed(3)+' µs':'—')}else for(const x of ['period','rpm','transitionCount','mean'])put(x,'—');
 const ok=!!q?.count;if(ok){selected=clamp(selected,0,q.count-1);const t=q.times[selected],gap=q.intervals[selected];put('timePos',(t*q.tickNs/1e6).toFixed(6)+' ms');put('gapPos',(gap*q.tickNs/1000).toFixed(3)+' µs');put('anglePos',(t/q.period*360).toFixed(6)+'°');put('eventIndex',fmt(selected+1)+' / '+fmt(q.count));put('ticks',fmt(gap));$('angleSlider').value=Math.round(t/q.period*10000)}else{for(const x of ['timePos','gapPos','anglePos','eventIndex','ticks'])put(x,'—');$('angleSlider').value=0}
 $('prevEvent').disabled=!ok||selected===0;$('nextEvent').disabled=!ok||selected===q.count-1;$('focusTrack').disabled=!ok;$('angleSlider').disabled=!ok;details(q);renderWave();if(full)renderHist();
}
wave.addEventListener('click',e=>{const q=decoded.get(cyl);if(!q?.count)return;const [x]=mousePos(e,wave),{start,end}=waveRange(q),t=start+clamp((x-72)/(wave.clientWidth-80),0,1)*(end-start);if(e.offsetY<wave.clientHeight/7)setSelected(nearest(q.times,t),false);else pick(t,false)});
wave.addEventListener('wheel',e=>{e.preventDefault();const q=decoded.get(cyl);if(!q?.count)return;focusTime=clamp(focusTime+e.deltaY*windowUs*1000/q.tickNs/200,0,q.period);renderWave()},{passive:false});
$('windowSize').onchange=e=>{windowUs=+e.target.value;renderWave()};
$('wavePrev').onclick=()=>moveWave(-.7);$('waveNext').onclick=()=>moveWave(.7);
function moveWave(dir){const q=decoded.get(cyl);if(q){focusTime=clamp(focusTime+dir*windowUs*1000/q.tickNs,0,q.period);renderWave()}}
$('prevEvent').onclick=()=>setSelected(selected-1);$('nextEvent').onclick=()=>setSelected(selected+1);$('angleSlider').oninput=e=>{const q=decoded.get(cyl);if(q?.count)setSelected(nearest(q.times,+e.target.value/10000*q.period))};
$('trackSelect').onchange=e=>selectCylinder(+e.target.value);
$('colorMode').onchange=e=>{mode=e.target.value;const l=$('legend');l.querySelector('.gradient').style.background=mode==='mono'?'#60e4cf':'';l.querySelector('.legend-labels').innerHTML=mode==='density'?'<span>Fewer</span><span>More</span>':mode==='mono'?'<span>Transition</span>':'<span>Short gap</span><span>Long gap</span>';legend();ProblemMap.activate();details(decoded.get(cyl));renderSoon();renderHist()};
$('grid').onchange=renderSoon;$('indexMark').onchange=renderSoon;
document.addEventListener('keydown',e=>{if(['INPUT','SELECT','BUTTON'].includes(document.activeElement.tagName))return;if(e.key.toLowerCase()==='f')fit();if(e.key==='+'||e.key==='=')$('zoomIn').click();if(e.key==='-')$('zoomOut').click();if(e.key==='ArrowLeft'){e.preventDefault();$('prevEvent').click()}if(e.key==='ArrowRight'){e.preventDefault();$('nextEvent').click()}});
function busy(state,msg){$('busy').hidden=!state;if(msg)put('busyText',msg)}
async function loadView(reset=false){
 const my=++token;busy(true,'Decoding side '+head+' · revolution '+(rev+1)+'…');const d=disk, h=head,r=rev;
 await new Promise(resolve=>setTimeout(resolve,30));if(my!==token)return;
 worker?.terminate();worker=null;const newMap=new Map();for(const track of d.tracks.values()){if(track.head!==h)continue;try{const q=decodeTrack(d,track,r);if(q){q.cylinder=track.cyl;newMap.set(track.cyl,q)}}catch(err){console.error(err)}
  if(newMap.size%10===0){await new Promise(resolve=>setTimeout(resolve,0));if(my!==token)return}
 }
 if(my!==token)return;
 ProblemMap.cancel();decoded=newMap;const available=[...decoded.keys()].sort((a,b)=>a-b);if(!decoded.has(cyl))cyl=available[0]??0;
 $('trackSelect').replaceChildren(...available.map(c=>new Option('Cylinder '+c,c)));
 const q=decoded.get(cyl);cursor=null;selected=0;focusTime=q?.times[0]??0;put('mapTitle','Side '+h+' / Revolution '+(r+1));
 document.querySelectorAll('#sides button').forEach(b=>b.classList.toggle('active',+b.dataset.head===h));
 $('revSelect').value=String(r);if(reset)fit();updateInspector(true);busy(false);renderSoon();analyze(newMap);
}
function setDisk(d){
 worker?.terminate();worker=null;details(null);
 disk=d;head=[...d.tracks.values()].some(t=>t.head===0)?0:1;rev=0;cyl=0;selected=0;decoded=new Map();
 put('filename',d.name);$('filename').title=d.name;put('fileStatus',d.demo?'Synthetic demonstration':d.checksumState==='Verified'?'Checksum verified':'SCP · '+d.checksumState);
 put('trackCount',fmt(d.tracks.size));put('revCount',d.revs);put('resolution',d.resolution+' ns');put('indexAligned',d.flags&1?'Yes':'No');put('fileSize',d.demo?'Demo':(d.size/1048576).toFixed(2)+' MiB');
 put('parseNote',d.demo?'Illustrative flux data. Open your own SCP image to explore an actual capture.':d.warnings.length?d.warnings.slice(0,3).join(' · ')+(d.warnings.length>3?' · '+(d.warnings.length-3)+' more warnings':''):'Standard floppy capture · checksum '+d.checksumState.toLowerCase()+'.');
 $('revSelect').replaceChildren(...Array.from({length:d.revs},(_,i)=>new Option('Revolution '+(i+1),i)));
 document.querySelectorAll('#sides button').forEach(b=>{b.disabled=![...d.tracks.values()].some(t=>t.head===+b.dataset.head)});
 loadView(true);
}
const demoSelect = $('demoSelect');
let activeSource = 'synthetic';
let pendingCapture;

async function openCapture(source, file) {
 pendingCapture?.abort();
 const request = pendingCapture = new AbortController();
 const name = file?.name ?? source.split('/').pop();
 try {
  let capture;
  if (source === 'synthetic') {
   capture = demoDisk();
  } else {
   busy(true, file ? 'Reading ' + name + '…' : 'Downloading ' + name + '…');
   const bytes = file ? await file.arrayBuffer() : await downloadSample(source, request.signal);
   if (request.signal.aborted) return;
   capture = parseSCP(bytes, name);
   if (!file && capture.checksumState !== 'Verified') throw Error('Sample checksum failed');
  }
  activeSource = source;
  demoSelect.value = source;
  setDisk(capture);
  if (!file && !capture.demo) {
   put('parseNote', 'Five revolutions · Physical cylinders 0, 2, 4… correspond to logical cylinders 0, 1, 2…');
  }
 } catch (err) {
  if (request.signal.aborted) return;
  demoSelect.value = activeSource;
  busy(false);
  put('parseNote', 'Could not open ' + name + ': ' + err.message);
 } finally {
  if (pendingCapture === request) pendingCapture = null;
 }
}

async function downloadSample(path, signal) {
 const response = await fetch(path, {signal});
 if (!response.ok) throw Error('Download failed (HTTP ' + response.status + ')');
 const length = Number(response.headers.get('content-length'));
 if (!length || !response.body || response.headers.has('content-encoding')) return response.arrayBuffer();
 const bytes = new Uint8Array(length);
 const reader = response.body.getReader();
 let received = 0;
 while (true) {
  const {done,value} = await reader.read();
  if (done) break;
  bytes.set(value,received);
  received += value.length;
  put('busyText','Downloading sample · '+Math.floor(100*received/length)+'%');
 }
 if (received !== length) throw Error('Incomplete download');
 return bytes.buffer;
}

function openFile(file) {
 if (file) openCapture('local', file);
}
demoSelect.onchange = () => openCapture(demoSelect.value);

$('openBtn').onclick=()=>$('fileInput').click();$('fileInput').onchange=e=>{openFile(e.target.files[0]);e.target.value=''};
document.querySelectorAll('#sides button').forEach(b=>b.onclick=()=>{if(head!==+b.dataset.head){head=+b.dataset.head;loadView()}});
$('revSelect').onchange=e=>{rev=+e.target.value;loadView()};
$('helpBtn').onclick=()=>$('about').showModal();$('closeAbout').onclick=()=>$('about').close();
let dropDepth=0;window.addEventListener('dragenter',e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();dropDepth++;$('dropOverlay').hidden=false}});window.addEventListener('dragover',e=>e.preventDefault());window.addEventListener('dragleave',e=>{if(--dropDepth<=0){dropDepth=0;$('dropOverlay').hidden=true}});window.addEventListener('drop',e=>{e.preventDefault();dropDepth=0;$('dropOverlay').hidden=true;openFile(e.dataTransfer.files[0])});
new ResizeObserver(()=>{renderSoon();if(disk){renderWave();renderHist()}}).observe($('stage'));new ResizeObserver(()=>{if(disk){renderWave();renderHist()}}).observe(wave);
bindInspection();demoSelect.value='synthetic';setDisk(demoDisk());
