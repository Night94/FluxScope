"use strict";
let worker,
  cursor = null;
const ink = {
  valid: "#42b5a0",
  "header error": "#ed78bb",
  "data error": "#fa635e",
  partial: "#edba61",
  sync: "#ae88fa",
  gap: "#364957",
  unknown: "#555861",
};
const hex = (v) => v.toString(16).padStart(2, "0").toUpperCase();
function analyze(map) {
  const queue = [...map.values()].filter((q) => q.count);
  if (!queue.length) return;
  if (location.protocol === "file:") {
    const q = decoded.get(cyl);
    if (q) q.m = { error: "Run start.bat to enable MFM decoding." };
    updateInspector(false);
    return;
  }
  const job = (worker = new Worker("worker.js"));
  let index = 0;
  function send() {
    const q = queue[index];
    job.postMessage({
      times: q.times,
      tickNs: q.tickNs,
      rate: +$("rate").value,
    });
  }
  job.onerror = () => {
    job.terminate();
    put("detail", "Decoder unavailable. Run start.bat for worker support.");
  };
  job.onmessage = ({ data: m }) => {
    if (worker !== job) return;
    const q = queue[index++];
    q.m = m;
    if(mode==="issues")ProblemMap.enqueue(q);
    if (m.ideal) {
      q.quality = new Float32Array(BINS);
      for (let i = 0; i < q.count; i++) {
        const b = Math.floor((q.times[i] / q.period) * BINS);
        q.quality[b] += Math.abs(q.times[i] - m.ideal[i]) / m.nominal;
      }
    }
    if (q === decoded.get(cyl)) { updateInspector(false); if(m.bits)resumePayload(q); }
    renderSoon();
    if (index < queue.length) send();
    else job.terminate();
  };
  send();
}
function time(m, k) {
  const i = lowerBound(m.cell, k);
  if (i === 0) return m.ideal[0] + k * m.nominal;
  if (i === m.cell.length)
    return m.ideal[i - 1] + (k - m.cell[i - 1]) * m.nominal;
  return (
    m.ideal[i - 1] +
    ((m.ideal[i] - m.ideal[i - 1]) * (k - m.cell[i - 1])) /
      (m.cell[i] - m.cell[i - 1])
  );
}
function boundary(m, b) {
  return time(m, m.starts[b] ?? m.bits.length) - m.nominal / 2;
}
function at(m, t) {
  let l = 0,
    h = m.bits.length;
  while (l < h) {
    const mid = (l + h) >> 1;
    if (time(m, mid) < t) l = mid + 1;
    else h = mid;
  }
  return clamp(
    l && t - time(m, l - 1) < time(m, l) - t ? l - 1 : l,
    0,
    m.bits.length - 1,
  );
}
function findRange(items, b) {
  let l = 0,
    h = items.length;
  while (l < h) {
    const mid = (l + h) >> 1;
    if (items[mid].end <= b) l = mid + 1;
    else h = mid;
  }
  return items[l]?.start <= b ? items[l] : null;
}
function position(q) {
  const m = q.m,
    t = cursor ?? q.times[selected],
    k = at(m, t),
    b = lowerBound(m.starts, k + 1) - 1;
  return { k, b, s: findRange(m.sectors, b) };
}
function details(q) {
  $("openBytes").disabled=true;
  const m = q?.m,
    list = $("sector");
  if (list.source !== m) {
    list.source = m;
    list.replaceChildren(
      new Option("Choose sector", ""),
      ...(m?.sectors || []).map(
        (s, i) =>
          new Option(
            "R " +
              (s.chrn[2] ?? "?") +
              " · " +
              s.status +
              (s.deleted ? " · deleted" : ""),
            i,
          ),
      ),
    );
  }
  for (const id of ["byte", "bit", "event"]) $(id).value = "";
  for (const id of ["sectorFit", "byteFit", "byte", "bit"])
    $(id).disabled = true;
  if (!m?.ideal)
    return put(
      "detail",
      m?.error || (!q?.count ? "No events" : "Recovering clock…"),
    );
  const us = (t) => ((t * q.tickNs) / 1000).toFixed(4);
  const lines = [
    m.rate + " kbps · " + m.sectors.length + " sectors",
    "Ideal #" + (selected + 1) + " · " + us(m.ideal[selected]) + " µs",
    "Error " +
      ((q.times[selected] - m.ideal[selected]) * q.tickNs).toFixed(1) +
      " ns",
    "Next gap " +
      (selected + 1 < q.count ? us(q.intervals[selected + 1]) + " µs" : "—"),
  ];
  $("event").value = selected + 1;
  if (m.bits) {
    const { k, b, s } = position(q);
    if(mode==="issues" && s?.data<=b && b<s.data+s.size)
      lines.push(ProblemMap.describe(q,s,b-s.data));
    if (cursor != null)
      lines.push(
        "Nearest event #" + (selected + 1) + " · cursor " + us(cursor) + " µs",
      );
    list.value = s ? m.sectors.indexOf(s) : "";
    $("sectorFit").disabled = !s;
    if (s) {
      const check = (v) => (v == null ? "incomplete" : v ? "OK" : "bad");
      lines.push(
        "CHRN " + s.chrn.join(" / "),
        "ID CRC " + check(s.headerCRC) + " · Data CRC " + check(s.dataCRC),
      );
      $("openBytes").disabled = $("byte").disabled = !s.size;
      $("byte").max = s.size - 1;
    }
    const j = m.starts[b];
    if (j !== undefined && k - j < 16) {
      $("byteFit").disabled = $("bit").disabled = false;
      $("bit").value = (k - j) >> 1;
      const v = m.values[b],
        a = boundary(m, b),
        z = boundary(m, b + 1),
        lo = lowerBound(q.times, a),
        hi = lowerBound(q.times, z);
      if (s?.data <= b && b < s.data + s.size) $("byte").value = b - s.data;
      lines.push(
        (findRange(m.fields, b)?.name || "Gap / unknown") +
          " · " +
          (m.aligned ? "sync aligned" : "assumed phase"),
        "0x" +
          hex(v) +
          " · " +
          v +
          " · " +
          v.toString(2).padStart(8, "0") +
          (v >= 32 && v < 127 ? " · “" + String.fromCharCode(v) + "”" : ""),
        ((a / q.period) * 360).toFixed(5) +
          "° · " +
          (hi > lo
            ? "#" +
              (lo + 1) +
              "–" +
              hi +
              "\n" +
              us(q.times[lo]) +
              "–" +
              us(q.times[hi - 1]) +
              " µs"
            : "No measured events"),
        "Cell " +
          k +
          " · " +
          ((k - j) % 2 ? "data" : "clock") +
          " " +
          m.bits[k] +
          (m.flags[k] & 4 ? " · missing clock" : "") +
          (m.flags[k] & 3 ? " · suspect" : ""),
        "Pair " +
          m.bits[j + ((k - j) & ~1)] +
          m.bits[j + ((k - j) | 1)] +
          (m.flags.subarray(j, j + 16).some((f) => f & 3)
            ? " · suspect byte"
            : ""),
      );
    }
  } else lines.push("Cell budget exceeded · raw view");
  put("detail", lines.join("\n"));
}
function pick(t, center = true) {
  const q = decoded.get(cyl);
  if (!q?.count) return;
  cursor = t;
  selected = nearest(q.times, t);
  if (center) focusTime = t;
  updateInspector(false);
  renderSoon();
}
function frameRange(a, z) {
  const q = decoded.get(cyl),
    L = layout();
  zoom = clamp(
    (Math.min(L.w, L.h) * 0.8 * q.period) /
      ((z - a) * TAU * radius(cyl) * Math.min(L.w, L.h) * 0.45),
    1,
    100000,
  );
  const [x, y] = pointAt(cyl, (a + z) / 2 / q.period);
  panX += L.w / 2 - x;
  panY += L.h / 2 - y;
  renderSoon();
}
function jump(kind) {
  const q = decoded.get(cyl),
    m = q?.m;
  if (!m?.bits) return;
  let { s, b } = position(q);
  if (kind === "sector") {
    if ($("sector").value === "") return;
    s = m.sectors[+$("sector").value];
    pick(time(m, m.starts[s.start]));
  }
  if (kind === "sector" || kind === "sectorFit") {
    if (s) frameRange(boundary(m, s.start), boundary(m, s.end));
    return;
  }
  if (kind === "byte") {
    if (!s?.size) return;
    b = s.data + clamp(Math.trunc(+$("byte").value), 0, s.size - 1);
  }
  if (m.starts[b] === undefined) return;
  if (kind !== "byteFit")
    pick(
      time(
        m,
        m.starts[b] +
          (kind === "bit"
            ? 2 * clamp(Math.trunc(+$("bit").value), 0, 7) + 1
            : 0),
      ),
    );
  frameRange(boundary(m, b), boundary(m, b + 1));
}
function bindInspection() {
  for (const id of ["sector", "byte", "bit"]) $(id).onchange = () => jump(id);
  for (const id of ["sectorFit", "byteFit"]) $(id).onclick = () => jump(id);
  $("event").onchange = () => {
    setSelected(Math.trunc(+$("event").value) - 1);
    focusSelected();
  };
  $("trackFit").onclick = () => {
    zoom = 1 / (radius(cyl) + layout().step / 2);
    panX = panY = 0;
    renderSoon();
  };
  $("rate").onchange = () => loadView();
}
function legend() {
  $("grayKey").hidden=mode!=="gray";
  const key = $("legend");
  key.hidden=mode==="issues";
  $("issueKey").hidden=mode!=="issues";
  const categorical = mode === "layout" || mode === "crc";
  key.querySelector(".gradient").hidden = categorical;
  if (mode === "gray") {
    key.querySelector(".gradient").style.background="linear-gradient(to right, black, white)"
    key.querySelector(".legend-labels").innerHTML="<span>0</span><span>255</span>"
    return
  }
  if (categorical || mode === "quality")
    key.querySelector(".legend-labels").textContent = categorical
      ? "Sector key below"
      : "Low → high phase error";
}
function cellColor(m, k, j) {
  const f = m.flags[k];
  return f & 3
    ? "#ff8975"
    : f & 4
      ? ink.sync
      : (k - j) % 2
        ? "#62e2c1"
        : "#74afff";
}
// Shared field and cell traversal for radial and Cartesian projections.
function layers(q, a, z, px, region, label, line) {
  const m = q.m;
  if (!m?.bits) return;
  const first = Math.max(0, lowerBound(m.starts, at(m, a)) - 1),
    last = lowerBound(m.starts, at(m, z) + 1);
  for (const s of m.sectors) {
    if (s.end <= first || s.start >= last) continue;
    const x = boundary(m, s.start),
      y = boundary(m, s.end);
    region(
      x,
      y,
      mode === "layout" && s.status === "valid"
        ? rgb(palette((s.chrn[2] % 10) / 10))
        : ink[s.status],
      s.chrn[2] ?? "?",
    );
  }
  if (px < 0.04) return;
  for (const f of m.fields) {
    if (f.end <= first || f.start >= last) continue;
    region(
      boundary(m, f.start),
      boundary(m, f.end),
      ["C2", "A1"].includes(f.name) ? ink.sync : null,
      f.name,
      true,
    );
  }
  if (px < 1.6) return;
  for (let b = first; b < last; b++) {
    const j = m.starts[b];
    label(time(m, j + 7.5), hex(m.values[b]), "hex", "#effaff");
    if (px < 7) continue;
    for (let k = j; k < j + 16; k++) {
      const color = cellColor(m, k, j),
        t = time(m, k);
      line(t - m.nominal / 2, "grid", "#405464");
      label(t, m.bits[k], "channel", color);
      if ((k - j) % 2) label(t, m.bits[k], "data", color);
    }
  }
}
function drawLayers(L) {
  const { cx, cy, w, h, scale, step } = L;
  const center = angle(w / 2 - cx, h / 2 - cy) / TAU;
  const half = Math.hypot(w, h) / 2;
  ctx.save();
  ctx.textAlign = "center";
  ctx.font = "12px monospace";
  for (const [c, q] of decoded) {
    const m = q.m,
      r = radius(c) * scale,
      band = step * scale * 0.84;
    if (
      !m?.bits ||
      Math.abs(Math.hypot(w / 2 - cx, h / 2 - cy) - r) > half + band
    )
      continue;
    const px = (TAU * r * m.nominal) / q.period,
      span = r <= half ? 1 : Math.asin(half / r) / TAU + 0.00001;
    const overview = ["layout", "crc"].includes(mode);
    if (!overview && zoom < 4) continue;
    if (c === cyl)
      put(
        "lod",
        px >= 7
          ? "CHANNEL GRID · GOLD IDEAL / MINT MEASURED"
          : px >= 1.6
            ? "HEX BYTES"
            : overview || m.sectors.length
              ? "SECTOR FIELDS"
              : "RAW FLUX",
      );
    const theta = (t) => (TAU * t) / q.period - Math.PI / 2;
    function arc(x, y, color, width, offset = 0) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(cx, cy, r + offset, theta(x), theta(y));
      ctx.stroke();
    }
    function label(t, value, row, color) {
      const d = theta(t);
      ctx.save();
      ctx.translate(cx + r * Math.cos(d), cy + r * Math.sin(d));
      ctx.rotate(d + Math.PI / 2);
      ctx.fillStyle = color;
      ctx.fillText(
        value,
        0,
        4 +
          ({ channel: 18, data: 35, hex: 0, sector: -18, field: -89 }[row] ||
            0),
      );
      ctx.restore();
    }
    for (let wrap = -1; wrap <= 1; wrap++) {
      const a = Math.max(0, center - span + wrap) * q.period,
        z = Math.min(1, center + span + wrap) * q.period;
      if (z <= a) continue;
      if (overview || (m.sectors.length && zoom >= 4))
        arc(a, z, m.sectors.length ? ink.gap : ink.unknown, band);
      if (!overview && px < 1.6 && !m.sectors.length) continue;
      layers(
        q,
        a,
        z,
        px,
        (x, y, color, name, field) => {
          if (field && !color && px < 1.6) return;
          if (color)
            arc(x, y, color, px >= 1.6 ? 8 : band, px >= 1.6 ? -76 : 0);
          if (
            field &&
            px >= 1.6 &&
            ((y - x) * px) / m.nominal > name.length * 8
          )
            label((x + y) / 2, name, "field", "#dce7ee");
          if (!field) {
            arc(x, x + Math.min(y - x, q.period / (TAU * r)), "#101922", band);
            if (((y - x) * px) / m.nominal > 32 && band > 14 && px < 1.6)
              label((x + y) / 2, name, "hex", "#101922");
          }
        },
        label,
        (t) =>
          arc(
            t,
            t + (0.85 * q.period) / (TAU * r),
            "#567487",
            Math.min(100, band),
          ),
      );
      if (px >= 2) {
        for (let i = lowerBound(q.times, a); i < lowerBound(q.times, z); i++)
          arc(
            q.times[i],
            q.times[i] + (1.6 * q.period) / (TAU * r),
            "#60e4cf",
            26,
            55,
          );
      }
      if (px >= 7) {
        for (let i = lowerBound(m.ideal, a); i < lowerBound(m.ideal, z); i++)
          arc(
            m.ideal[i],
            m.ideal[i] + q.period / (TAU * r),
            "#ffc966",
            30,
            -44,
          );
      }
    }
    if (c === cyl && cursor != null) {
      const { b, s } = position(q);
      if (s && px < 1.6)
        arc(boundary(m, s.start), boundary(m, s.end), "#ffe6a1", 2, band / 2);
      if (px >= 1.6 && b >= 0)
        arc(boundary(m, b), boundary(m, b + 1), "#ffe6a1", 2, 9);
      arc(cursor, cursor + q.period / (TAU * r), "#fff", Math.min(120, band));
    }
  }
  ctx.restore();
}
function drawTimeline() {
  const [w, h] = adaptiveCanvas(wave),
    g = wave.getContext("2d"),
    q = decoded.get(cyl);
  g.clearRect(0, 0, w, h);
  if (!q?.count) return;
  const { start, end } = waveRange(q),
    scale = (w - 80) / (end - start),
    x = (t) => 72 + (t - start) * scale,
    row = h / 7;
  const rows = [
    "Measured",
    "Grid",
    "Channel",
    "Data",
    "Hex",
    "Fields",
    "Δ time",
  ];
  g.font = "11px monospace";
  rows.forEach((name, i) => {
    g.fillStyle = "#9bb4c4";
    g.fillText(name, 4, (i + 0.5) * row + 4);
  });
  g.save();
  g.beginPath();
  g.rect(72, 0, w - 72, h);
  g.clip();
  function line(t, key, color, height = row) {
    g.fillStyle = color;
    g.fillRect(x(t), rows.indexOf(key) * row, 1.4, height);
  }
  const m = q.m;
  g.textAlign = "center";
  layers(
    q,
    start,
    end,
    scale * m?.nominal,
    (a, b, color, name, field) => {
      if (color) {
        g.fillStyle = color;
        g.fillRect(x(a), row * 5, x(b) - x(a), row);
      }
      if (field && x(b) - x(a) > name.length * 7) {
        g.fillStyle = color ? "#07141e" : "#fff";
        g.fillText(name, (x(a) + x(b)) / 2, row * 5.5 + 4);
      }
    },
    (t, v, key, color) => {
      g.fillStyle = color;
      g.fillText(v, x(t), row * { channel: 2.5, data: 3.5, hex: 4.5 }[key] + 4);
    },
    (t) => line(t, "Grid", "#7195ac"),
  );
  for (let i = lowerBound(q.times, start); i < lowerBound(q.times, end); i++) {
    line(q.times[i], "Measured", i === selected ? "#ffd278" : "#60e4cf");
    if (m?.ideal) {
      const e = (q.times[i] - m.ideal[i]) / m.nominal;
      g.fillStyle = e < 0 ? "#74afff" : "#ff8975";
      g.fillRect(x(q.times[i]), 6.5 * row, 2, -clamp(e, -0.5, 0.5) * row);
    }
  }
  g.fillStyle = "#ffd278";
  g.fillRect(x(cursor ?? q.times[selected]), 0, 1, h);
  g.restore();
  put("windowText", windowUs + " µs · Δ late ↑ early ↓");
}

