const { test } = require("node:test");
const assert = require("node:assert/strict");
const { build, sample } = require("../dist/grayscale.js");
test("grayscale preserves byte intensity, partial payloads and non-data gaps", () => {
  const spans = build(
    {
      sectors: [{ size: 2, data: 1 }, { size: 0 }, { size: 1, data: 4 }],
      values: [251, 0, 255, 254, 135],
    },
    (_, b) => [0, 10, 20, 50, 70, 80][b],
  );
  assert.equal(sample(spans, 15, 1), 0);
  assert.equal(sample(spans, 32, 1), 255);
  assert.equal(sample(spans, 75, 1), 135);
  assert.equal(sample(spans, 30, 40), 191);
  assert.equal(sample(spans, 20, 2), 128);
  for (const t of [0, 9, 50, 65, 80]) assert.equal(sample(spans, t, 1), null);
});
