"use strict";
const MFM = (() => {
  function crc(bytes) {
    let c = 65535;
    for (const b of bytes) {
      c ^= b << 8;
      for (let i = 0; i < 8; i++)
        c = ((c << 1) ^ (c & 32768 ? 0x1021 : 0)) & 65535;
    }
    return c;
  }
  function estimate(times, ns) {
    let best = Infinity,
      rate = 250;
    for (const candidate of [250, 300, 500]) {
      let cost = 0;
      for (
        let i = 1;
        i < times.length;
        i += Math.max(1, Math.floor(times.length / 4096))
      ) {
        const n = ((times[i] - times[i - 1]) * ns * candidate) / 500000;
        cost += Math.min(1, (n - Math.max(2, Math.min(4, Math.round(n)))) ** 2);
      }
      if (cost < best) {
        best = cost;
        rate = candidate;
      }
    }
    return rate;
  }
  // Each event anchors one cell. Interior zero cells interpolate adjacent PLL anchors.
  function recover(times, ns, rate) {
    rate = rate || estimate(times, ns);
    const nominal = 500000 / rate / ns,
      ideal = new Float64Array(times.length),
      cell = new Uint32Array(times.length);
    let period = nominal,
      phaseCorrection = 0;
    ideal[0] = times[0];
    for (let i = 1; i < times.length; i++) {
      const delta = times[i] - ideal[i - 1] - phaseCorrection;
      const steps = Math.max(1, Math.round(delta / period));
      cell[i] = cell[i - 1] + steps;
      ideal[i] = ideal[i - 1] + phaseCorrection + steps * period;
      const error = times[i] - ideal[i];
      if (steps >= 2 && steps <= 4)
        period = Math.max(
          0.85 * nominal,
          Math.min(1.15 * nominal, period + (0.045 * error) / steps),
        );
      // Apply phase correction to the next prediction, retaining the pre-correction reference.
      phaseCorrection = 0.55 * error;
    }
    return { rate, nominal, ideal, cell };
  }
  const A1 = 0x4489,
    C2 = 0x5224;
  function decode(times, ns, rate) {
    const m = recover(times, ns, rate),
      { cell, ideal, nominal } = m;
    const length = (cell.at(-1) ?? -1) + 1;
    if (length > 2000000)
      return { ...m, sectors: [], fields: [], limited: true };
    const bits = new Uint8Array(length),
      flags = new Uint8Array(length);
    for (let i = 0; i < cell.length; i++) {
      const k = cell[i],
        gap = k - cell[i - 1];
      bits[k] = 1;
      if (gap < 2 || gap > 4 || Math.abs(times[i] - ideal[i]) > 0.32 * nominal)
        flags.fill(1, cell[i - 1] + 1, k + 1);
    }
    const marks = [];
    let word = 0;
    for (let k = 0; k < length; k++) {
      word = ((word << 1) | bits[k]) & 65535;
      if (word === A1 || word === C2) {
        const start = k - 15,
          last = marks.at(-1);
        if (last?.end === start && last.word === word) last.end += 16;
        else {
          if (last && last.end > start) marks.pop();
          marks.push({ start, end: k + 1, word });
        }
      }
    }
    // C2 can occur across an ordinary byte boundary. Prefer repeated sync.
    const anchor = marks.find((x) => x.end - x.start >= 48);
    if (anchor) {
      let write = 0;
      for (const a of marks) {
        // An isolated C2 inside a payload is insufficient to delimit an IBM field.
        if (a.end - a.start >= 32 || (a.word === A1 && (a.start - anchor.start) % 16 === 0))
          marks[write++] = a;
      }
      marks.length = write;
    }
    const phase = (anchor ?? marks[0])?.start % 16 || 0;
    const bytes = new Uint8Array(Math.floor((length - phase) / 16));
    // A sync word establishes alignment again after a slip.
    const starts = [],
      fields = [],
      sectors = [];
    let cursor = phase,
      pending;
    function read(start, end) {
      while (start + 16 <= end) {
        let value = 0;
        for (let k = start; k < start + 16; k += 2) {
          if (k && bits[k] !== Number(!bits[k - 1] && !bits[k + 1]))
            flags[k] |= 2;
          value = value * 2 + bits[k + 1];
        }
        bytes[starts.length] = value;
        starts.push(start);
        start += 16;
      }
    }
    for (const mark of marks) {
      if (mark.start < cursor) continue;
      read(cursor, mark.start);
      mark.index = starts.length;
      read(mark.start, mark.end);

      for (let k = mark.start; k < mark.end; k += 16) {
        for (let j = k; j < k + 16; j++) flags[j] &= 1;
        flags[k + (mark.word === A1 ? 10 : 8)] |= 4;
      }
      cursor = mark.end;
    }
    read(cursor, length);
    const values = bytes.subarray(0, starts.length);
    function field(start, end, name) {
      if (end > start) fields.push({ start, end, name });
    }
    for (let i = 0; i < marks.length; i++) {
      const a = marks[i],
        next = marks[i + 1]?.index ?? values.length;
      const p = a.index + (a.end - a.start) / 16,
        code = p < next ? values[p] : -1;
      const sync = a.word === A1 ? "A1" : "C2";
      field(a.index, p, sync);
      if (p >= next) continue;
      if (sync === "C2" || ![254, 251, 248].includes(code)) {
        if (sync === "C2" && code === 252) pending = null;
        field(p, p + 1, sync === "C2" && code === 252 ? "IAM" : "Unknown");
        continue;
      }
      const header = code === 254;
      let s = header ? null : pending;
      if (!s) {
        s = { start: a.index, end: p + 1, chrn: [], status: "partial" };
        sectors.push(s);
      }
      pending = header ? s : null;
      const n = header ? 4 : s.chrn[3] <= 7 ? 128 << s.chrn[3] : null;
      const stop = Math.min(next, p + 1 + (n ?? Infinity));
      const end = Math.min(next, stop + 2);
      const valid =
        n !== null && end === p + n + 3 && p - a.index >= 3
          ? crc(values.subarray(p - 3, end)) === 0
          : null;
      field(p, p + 1, header ? "IDAM" : code === 248 ? "Deleted DAM" : "DAM");
      field(p + 1, stop, header ? "CHRN" : "Payload");
      field(stop, end, header ? "ID CRC" : "Data CRC");
      s.end = end;
      if (header) {
        s.chrn = Array.from(values.slice(p + 1, stop));
        s.headerCRC = valid;
      } else {
        s.data = p + 1;
        s.size = stop - p - 1;
        s.deleted = code === 248;
        s.dataCRC = valid;
      }
      s.status =
        s.headerCRC === false
          ? "header error"
          : s.dataCRC === false
            ? "data error"
            : s.headerCRC && s.dataCRC
              ? "valid"
              : "partial";
    }
    const ranges = [];
    let offset = 0;
    for (const f of fields) {
      if (f.start > offset)
        ranges.push({
          start: offset,
          end: f.start,
          name: sectors.length ? "Gap" : "Unknown",
        });
      ranges.push(f);
      offset = f.end;
    }
    if (offset < values.length)
      ranges.push({
        start: offset,
        end: values.length,
        name: sectors.length ? "Gap" : "Unknown",
      });
    return {
      ...m,
      bits,
      flags,
      values,
      starts: Uint32Array.from(starts),
      fields: ranges,
      sectors,
      aligned: marks.length > 0,
    };
  }
  return { decode, recover, crc };
})();
if (typeof module !== "undefined") module.exports = MFM;
