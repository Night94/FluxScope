const test = require("node:test");
const assert = require("node:assert/strict");
const Evidence = require("../dist/evidence.js");
const Issues = require("../dist/issues.js");

function reading(values, { id = 7, shift = 0, illegal = -1, late = -1 } = {}) {
  const m = {
    nominal: 80,
    values: Uint8Array.from(values),
    flags: new Uint8Array(shift + 16 * values.length),
    starts: values.map((_, i) => shift + 16 * i),
    bits: [],
    cell: [],
    ideal: [],
    sectors: [
      {
        chrn: [3, 1, id, 2],
        data: 0,
        size: values.length,
        headerCRC: true,
        dataCRC: false,
      },
    ],
  };
  if (illegal >= 0) m.flags[m.starts[illegal]] |= 2;
  for (let i = shift; i < m.flags.length; i += 2) {
    m.cell.push(i);
    m.ideal.push(80 * i);
  }
  const times = m.ideal.slice();
  if (late >= 0) times[8 * late] += 30;
  return { m, times, tickNs: 25 };
}
test("disk map combines independent suspect and difference evidence at aligned payload offsets", () => {
  const reference = reading([12, 10, 255, 0], { illegal: 0 });
  const spans = Issues.begin(reference, Evidence);
  Issues.merge(
    spans,
    reading([12, 11, 255, 0], { shift: 324, late: 1 }),
    Evidence,
  );
  Issues.merge(spans, reading([12, 10, 15, 0], { shift: 42 }), Evidence);
  Issues.classify(spans, 32, Evidence);
  assert.deepEqual([...spans[0].codes], [1, 3, 2, 0]);
  Issues.classify(spans, 40, Evidence);
  assert.deepEqual([...spans[0].codes], [1, 2, 2, 0]);
  assert.deepEqual([...reference.m.values], [12, 10, 255, 0]);
});
test("unmatched, duplicate and absent offsets never imply agreement or disagreement", () => {
  const spans = Issues.begin(reading([1, 2, 3]), Evidence);
  const duplicate = reading([55, 55, 55]);
  duplicate.m.sectors.push({ ...duplicate.m.sectors[0] });
  Issues.merge(spans, duplicate, Evidence);
  Issues.merge(spans, reading([8, 9, 10], { id: 3 }), Evidence);
  Issues.merge(spans, reading([1]), Evidence);
  Issues.classify(spans, 32, Evidence);
  assert.deepEqual([...spans[0].codes], [0, 4, 4]);
});
test("a single revolution can show encoding evidence without a difference", () => {
  const spans = Issues.begin(reading([2, 3], { illegal: 1 }), Evidence);
  Issues.classify(spans, 32, Evidence);
  assert.deepEqual([...spans[0].codes], [4, 5]);
});
