const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const MFM = require("../dist/mfm.js");
const Evidence = require("../dist/evidence.js");
const sample = runInNewContext(
  readFileSync(require.resolve("../dist/sample.js"), "utf8") + ";sample",
  { MFM },
);
function measure(rev) {
  const { times } = sample({ cyl: 0, id: 0, head: 0 }, rev);
  const m = MFM.decode(times, 25);
  const sector = Evidence.match(m, "0/0/6/2");
  return Evidence.measure({ m, times, tickNs: 25 }, sector);
}
test("demo distinguishes illegal clock, timing error, and different legal byte", () => {
  const rows = [0, 1, 2].map(measure);
  assert.equal(rows[0].illegal[48], 1);
  assert.ok(rows[0].gaps[48]);
  assert.equal(rows[1].illegal[96], 0);
  assert.equal(rows[1].gaps[96], 0);
  assert.ok(Evidence.suspect(rows[1], 96, 32));
  assert.ok(!Evidence.suspect(rows[1], 96, 40));
  assert.ok(rows[1].event[96] > 0);
  assert.ok(rows[1].peak[96] * rows[1].periodNs > 700);
  assert.deepEqual([...Evidence.differences(rows)], [144]);
  assert.equal(rows[2].values[144], 134);
  assert.ok(!Evidence.suspect(rows[2], 144, 32));
  assert.ok(rows.every((r) => r.dataCRC === false));
});
test("comparison requires unique CHRN and keeps partial payloads", () => {
  const s = { chrn: [1, 0, 7, 2], size: 2 };
  const m = { bits: [], sectors: [s] };
  assert.equal(Evidence.match(m, "1/0/7/2"), s);
  assert.equal(Evidence.match(m, "1/1/7/2").error, "ID missing");
  m.sectors.push({ ...s });
  assert.equal(Evidence.match(m, "1/0/7/2").error, "Duplicate CHRN");
  const rows = [{ values: [0, 255] }, { error: "No capture" }, { values: [1] }];
  assert.deepEqual([...Evidence.differences(rows)], [0]);
});
test("a long flux gap spanning a byte implicates that byte without inventing a transition", () => {
  const m = {
    values: Uint8Array.of(0, 1, 2),
    starts: [0, 16, 32],
    cell: [1, 35],
    ideal: [10, 350],
    nominal: 10,
    flags: new Uint8Array(48),
  };
  const row = Evidence.measure(
    { m, times: [10, 350], tickNs: 25 },
    { size: 3, data: 0 },
  );
  assert.deepEqual([...row.gaps], [0, 1, 1]);
  assert.equal(row.event[1], 0);
  assert.ok(Evidence.suspect(row, 1, 32));
});
