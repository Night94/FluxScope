const assert=require('node:assert/strict'),{parseSCP,decodeTrack}=require('../dist/scp.js');
// Two consecutive revolutions, deliberately containing a gap spanning the index
// and a 16-bit overflow word. Includes only side 1, cylinder 2.
const offset=0x2b0,id=5,revs=2,data=[[100,100,100,100,100],[100,0,100,100]];
const b=Buffer.alloc(offset+4+revs*12+18);
b.write('SCP');b[3]=0x24;b[5]=revs;b[6]=id;b[7]=id;b[8]=0x81;b[10]=2;
b.writeUInt32LE(offset,16+4*id);b.write('TRK',offset);b[offset+3]=id;
let p=offset+4+12*revs;
for(let i=0;i<revs;i++){
 let o=offset+4+12*i;
 b.writeUInt32LE(i===0?550:66000,o);
 b.writeUInt32LE(data[i].length,o+4);b.writeUInt32LE(p-offset,o+8);
 for(let x of data[i]){b.writeUInt16BE(x,p);p+=2}
}
let sum=0;for(let i=16;i<b.length;i++)sum=(sum+b[i])>>>0;b.writeUInt32LE(sum,12);
const disk=parseSCP(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'fixture.scp');
assert.equal(disk.checksumState,'Verified');assert.equal(disk.maxCyl,2);
const t=disk.tracks.get(id);
assert.deepEqual([...decodeTrack(disk,t,0).times],[100,200,300,400,500]);
assert.deepEqual([...decodeTrack(disk,t,1).times],[50,65686,65786]);
assert.deepEqual([...decodeTrack(disk,t,1).intervals],[100,65636,100]);
assert.throws(()=>parseSCP(new ArrayBuffer(9)),/signature/);
console.log('SCP parser: 2-revolution timing, overflow and side mapping passed.');
