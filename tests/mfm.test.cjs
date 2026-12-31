const { test } = require("node:test");
const assert = require("node:assert/strict");
const { decode, crc } = require("../dist/mfm.js");
function fixture(
  rate,
  { damage = false, truncate = false, drift = false, isolated = false } = {},
) {
  const raw = [];
  function word(w) {
    for (let i = 15; i >= 0; i--) raw.push((w >> i) & 1);
  }
  function byte(v) {
    for (let i = 7; i >= 0; i--) {
      const d = (v >> i) & 1;
      raw.push(+(!raw.at(-1) && !d), d);
    }
  }
  const gap = () => Array(16).fill(78).forEach(byte);
  function mark(v) {
    gap();
    for (let j = 0; j < 3; j++) word(v);
  }
  function block(bytes) {
    mark(0x4489);
    const c = crc([161, 161, 161, ...bytes]) ^ Number(damage);
    [...bytes, c >> 8, c & 255].forEach((v,i)=>{
      if(isolated && bytes[0]===248 && i===17)word(0x5224)
      else byte(v)
    });
  }
  mark(0x5224);
  byte(252);
  block([254, 27, 1, 13, 0]);
  block([248, ...Array.from({ length: 128 }, (_, i) => isolated && i===16 ? 194 : i)]);
  if (truncate) raw.length -= 384;
  else gap();
  const times = [],
    indices = [];
  let t = 0;
  raw.forEach((bit, i) => {
    t += (500000 / rate / 25) * (1 + (drift ? (0.055 * i) / raw.length : 0));
    if (bit) {
      times.push(t + 2 * Math.sin(i));
      indices.push(i);
    }
  });
  return { times, indices, raw };
}
test("CCITT check vector", () =>
  assert.equal(crc(Buffer.from("123456789")), 0x29b1));
for (const rate of [250, 300, 500])
  test(rate + " kbps with jitter and speed drift", () => {
    const { times, indices, raw } = fixture(rate, { drift: true });
    const m = decode(times, 25),
      s = m.sectors[0];
    assert.equal(m.rate, rate);
    assert.ok(m.fields.some((f) => f.name === "IAM"));
    assert.deepEqual(s.chrn, [27, 1, 13, 0]);
    assert.equal(s.status, "valid");
    assert.equal(s.deleted, true);
    assert.equal(m.values[s.data + 123], 123);
    assert.deepEqual([...m.bits], raw.slice(indices[0], indices.at(-1) + 1));
    assert.deepEqual(
      [...m.cell],
      indices.map((i) => i - indices[0]),
    );
    assert.ok(m.flags[m.starts[s.start] + 10] & 4);
    const j = m.starts[s.data + 123];
    assert.deepEqual(
      indices
        .filter((i) => i >= indices[0] + j && i < indices[0] + j + 16)
        .map((i) => times[indices.indexOf(i)]),
      times.filter((t, i) => m.cell[i] >= j && m.cell[i] < j + 16),
    );
    assert.deepEqual(
      [...new Set(indices.slice(1).map((n, i) => n - indices[i]))].sort(),
      [2, 3, 4],
    );
  });
test("CRC damage and truncation remain inspectable", () => {
  const bad = decode(fixture(250, { damage: true }).times, 25, 250).sectors[0];
  assert.equal(bad.headerCRC, false);
  assert.equal(bad.dataCRC, false);
  const partial = decode(fixture(250, { truncate: true }).times, 25).sectors[0];
  assert.equal(partial.status, "partial");
  assert.ok(partial.size > 0 && partial.size < 128);
});
test("outlier gaps retain measured anchors and uncertainty", () => {
  const m = decode([80, 240, 320, 800, 960], 25, 250);
  assert.deepEqual([...m.cell], [0, 2, 3, 9, 11]);
  assert.equal(m.flags[3] & 1, 1);
  assert.equal(m.flags[9] & 1, 1);
});

test("isolated C2 keeps the payload intact and its illegal clock visible",()=>{
 const m=decode(fixture(500,{isolated:true}).times,25)
 const s=m.sectors[0]
 assert.equal(s.size,128)
 assert.equal(s.dataCRC,true)
 assert.equal(m.values[s.data+16],194)
 assert.ok(m.flags[m.starts[s.data+16]+8]&2)
 assert.ok(m.fields.some(f=>f.name==='IAM'))
})
