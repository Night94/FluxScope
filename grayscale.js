"use strict";
// Cache each payload's angular boundaries and integrated intensity in SCP ticks.
// At disk scale a single pixel can cover many bytes. Weight them by duration.
const GrayMap = (() => {
  const cache = new WeakMap();
  function build(m, edge) {
    const spans = [];
    for (const sector of m.sectors) {
      if (!sector.size) continue;
      const edges = new Float64Array(sector.size + 1);
      const area = new Float64Array(edges.length);
      edges[0] = edge(m, sector.data);
      for (let i = 0; i < sector.size; i++) {
        const b = sector.data + i;
        edges[i + 1] = edge(m, b + 1);
        area[i + 1] = area[i] + (edges[i + 1] - edges[i]) * m.values[b];
      }
      spans.push({ edges, area, start: edges[0], end: edges.at(-1) });
    }
    return spans;
  }
  function integral(span, t) {
    const { edges, area } = span;
    if (t <= span.start) return 0;
    if (t >= span.end) return area.at(-1);
    let lo = 0,
      hi = edges.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (edges[mid] <= t) lo = mid;
      else hi = mid;
    }
    return (
      area[lo] +
      ((area[hi] - area[lo]) * (t - edges[lo])) / (edges[hi] - edges[lo])
    );
  }
  function sample(spans, t, width) {
    let lo = 0,
      hi = spans.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (spans[mid].end <= t) lo = mid + 1;
      else hi = mid;
    }
    const span = spans[lo];
    if (!span || t < span.start) return null;
    const a = Math.max(span.start, t - width / 2),
      b = Math.min(span.end, t + width / 2);
    return Math.round((integral(span, b) - integral(span, a)) / (b - a));
  }
  function track(m) {
    if (!m?.bits) return [];
    if (!cache.has(m)) cache.set(m, build(m, boundary));
    return cache.get(m);
  }
  return { build, sample, track };
})();
if (typeof module !== "undefined") module.exports = GrayMap;
