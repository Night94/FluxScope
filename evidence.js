"use strict";
// Store only payload evidence when comparing many revolutions.
const Evidence = (() => {
  function measure(q, s) {
    const { m, times, tickNs } = q;
    const values = m.values.slice(s.data, s.data + s.size);
    const illegal = new Uint8Array(s.size),
      gaps = new Uint8Array(s.size);
    const peak = new Float32Array(s.size),
      event = new Uint32Array(s.size);
    let i = 0;
    for (let b = 0; b < s.size; b++) {
      const start = m.starts[s.data + b],
        end = start + 16;
      for (let k = start; k < end; k++) if (m.flags[k] & 2) illegal[b]++;
      while (i < m.cell.length && m.cell[i] < start) i++;
      // Include invalid intervals entering or crossing the byte, even without an event inside.
      if (
        i < m.cell.length &&
        i > 0 &&
        m.cell[i] >= end &&
        m.cell[i] - m.cell[i - 1] > 4
      )
        gaps[b]++;
      while (i < m.cell.length && m.cell[i] < end) {
        const gap = m.cell[i] - m.cell[i - 1];
        if (gap < 2 || gap > 4) gaps[b]++;
        const error = (times[i] - m.ideal[i]) / m.nominal;
        if (!event[b] || Math.abs(error) > Math.abs(peak[b])) {
          peak[b] = error;
          event[b] = i + 1;
        }
        i++;
      }
    }
    return {
      start: s.start,
      values,
      illegal,
      gaps,
      peak,
      event,
      periodNs: m.nominal * tickNs,
      status: s.status,
      headerCRC: s.headerCRC,
      dataCRC: s.dataCRC,
      deleted: s.deleted,
    };
  }
  function match(m, id) {
    if (!m?.bits) return { error: m?.error || "No decoded cells" };
    const matches = m.sectors.filter(
      (s) => s.chrn.length === 4 && s.chrn.join("/") === id,
    );
    if (matches.length !== 1)
      return { error: matches.length ? "Duplicate CHRN" : "ID missing" };
    return matches[0].size ? matches[0] : { error: "No payload" };
  }
  function suspect(row, b, limit) {
    return !!(
      row.illegal[b] ||
      row.gaps[b] ||
      Math.abs(row.peak[b]) * 100 >= limit
    );
  }
  function differences(rows) {
    const seen = new Map(),
      diff = new Set();
    for (const row of rows) {
      if (!row.values) continue;
      row.values.forEach((v, b) => {
        if (seen.has(b) && seen.get(b) !== v) diff.add(b);
        else seen.set(b, v);
      });
    }
    return diff;
  }
  return { measure, match, suspect, differences };
})();
if (typeof module !== "undefined") module.exports = Evidence;
