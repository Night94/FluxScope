"use strict";
// Align only complete, unambiguous IDs. The reference supplies angular positions.
const Issues = (() => {
  function begin(q, evidence) {
    const m = q.m;
    const spans = [];
    for (const s of m.sectors) {
      if (!s.size) continue;
      const id = s.chrn.join("/");
      const unique = s.chrn.length === 4 && evidence.match(m, id) === s;
      const row = evidence.measure(q, s);
      const { illegal, gaps, peak, values } = row;
      spans.push({
        data: s.data,
        id: unique ? id : null,
        values,
        illegal,
        gaps,
        peak,
        reads: new Uint8Array(s.size).fill(1),
        diff: new Uint8Array(s.size),
      });
    }
    return spans;
  }
  function merge(spans, q, evidence) {
    for (const span of spans) {
      if (!span.id) continue;
      const s = evidence.match(q.m, span.id);
      if (s.error) continue;
      const row = evidence.measure(q, s);
      const n = Math.min(row.values.length, span.values.length);
      for (let i = 0; i < n; i++) {
        span.reads[i]++;
        if (row.values[i] !== span.values[i]) span.diff[i] = 1;
        span.illegal[i] |= row.illegal[i];
        span.gaps[i] |= row.gaps[i];
        if (Math.abs(row.peak[i]) > Math.abs(span.peak[i]))
          span.peak[i] = row.peak[i];
      }
    }
  }
  // 1 = encoding or timing evidence, 2 = changed value, 4 = no matching read.
  function classify(spans, limit, evidence) {
    for (const span of spans) {
      span.codes = new Uint8Array(span.values.length);
      for (let i = 0; i < span.codes.length; i++)
        span.codes[i] =
          (evidence.suspect(span, i, limit) ? 1 : 0) |
          (span.diff[i] ? 2 : 0) |
          (span.reads[i] < 2 ? 4 : 0);
    }
  }
  return { begin, merge, classify };
})();
if (typeof module !== "undefined") module.exports = Issues;
