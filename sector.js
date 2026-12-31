"use strict";
const panel = $("bytePanel"),
  grid = $("byteGrid"),
  viewport = $("byteViewport");
let rows = [],
  offset = 0,
  activeRev = 0,
  comparison = null,
  requestedByte = null,
  changed = new Set();
const columns = 16,
  leftMargin = 75,
  rowHeight = 29,
  headerHeight = 23;
let cellWidth = 40,
  blockHeight = 0;
function openBytes() {
  const q = decoded.get(cyl),
    m = q.m,
    { s, b } = position(q);
  if (!s?.size) return;
  const id = s.chrn.join("/");
  offset = b >= s.data && b < s.data + s.size ? b - s.data : 0;
  activeRev = rev;
  rows = Array.from({ length: disk.revs }, () => ({ error: "Reading…" }));
  rows[rev] = Evidence.measure(q, s);
  put(
    "byteHeading",
    "Cylinder " +
      cyl +
      " · Side " +
      head +
      "   /   CHRN " +
      (id || "unknown") +
      "   /   " +
      m.rate +
      " kbps",
  );
  panel.showModal();
  refreshBytes(true);
  if (disk.revs === 1) return;
  if (s.chrn.length !== 4 || Evidence.match(m, id) !== s) {
    rows = rows.map((row, i) => (i === rev ? row : { error: "Ambiguous ID" }));
    refreshBytes();
    return;
  }
  const job = (comparison = new Worker("compare-worker.js"));
  const queue = rows.map((_, i) => i).filter((i) => i !== rev);
  let index = 0;
  function next() {
    if (job !== comparison) return;
    if (index >= queue.length) {
      job.terminate();
      return;
    }
    try {
      const other = decodeTrack(
        disk,
        disk.tracks.get(cyl * 2 + head),
        queue[index],
      );
      if (!other?.count) return finish({ error: "No capture" });
      job.postMessage(
        {
          times: other.times,
          tickNs: other.tickNs,
          rate: +$("rate").value,
          id,
        },
        [other.times.buffer],
      );
    } catch (error) {
      finish({ error: error.message });
    }
  }
  function finish(row) {
    if (comparison !== job) return;
    rows[queue[index++]] = row;
    refreshBytes();
    setTimeout(next, 0);
  }
  job.onmessage = (e) => finish(e.data);
  job.onerror = () => {
    job.terminate();
    while (index < queue.length)
      rows[queue[index++]] = { error: "Decode failed" };
    refreshBytes();
  };
  next();
}
function limit() {
  return Number($("sensitivity").value);
}
function refreshBytes(center = false) {
  changed = Evidence.differences(rows);
  const all = new Set();
  for (const row of rows)
    row.values?.forEach((_, b) => {
      if (Evidence.suspect(row, b, limit())) all.add(b);
    });
  put(
    "byteSummary",
    all.size + " suspect offsets · " + changed.size + " differing offsets",
  );
  const length = Math.max(...rows.map((row) => row.values?.length || 0));
  $("payloadOffset").max = length - 1;
  cellWidth = clamp(
    Math.floor((viewport.clientWidth - leftMargin - 12) / columns),
    26,
    54,
  );
  blockHeight = headerHeight + rows.length * rowHeight + 7;
  $("byteSpace").style.height =
    Math.ceil(length / columns) * blockHeight + "px";
  $("byteSpace").style.width = leftMargin + columns * cellWidth + "px";
  if (center) centerByte();
  showByte();
}
function centerByte() {
  viewport.scrollTop =
    Math.floor(offset / columns) * blockHeight +
    headerHeight +
    activeRev * rowHeight -
    viewport.clientHeight / 2;
}
function showByte() {
  $("payloadOffset").value = offset;
  const row = rows[activeRev],
    v = row.values[offset];
  const reason = [];
  if (row.illegal[offset]) reason.push(row.illegal[offset] + " illegal clocks");
  if (row.gaps[offset]) reason.push(row.gaps[offset] + " invalid intervals");
  const peak = row.peak[offset];
  if (row.event[offset])
    reason.push(
      "Peak Δ " +
        (100 * peak).toFixed(1) +
        "% T (" +
        (peak * row.periodNs).toFixed(1) +
        " ns) at #" +
        row.event[offset],
    );
  else reason.push("No measured transition");
  put(
    "byteEvidence",
    "Rev " +
      (activeRev + 1) +
      " · +" +
      hex(offset).padStart(4, "0") +
      " · 0x" +
      hex(v) +
      " / " +
      v +
      " · " +
      reason.join(" · "),
  );
  const check = (x) => (x == null ? "?" : x ? "OK" : "bad");
  put(
    "byteCompare",
    rows
      .map((r, i) => {
        const value = r.values?.[offset];
        if (value == null)
          return "R" + (i + 1) + " " + (r.error || "truncated");
        return (
          "R" +
          (i + 1) +
          "  " +
          hex(value) +
          "  ID " +
          check(r.headerCRC) +
          " / Data " +
          check(r.dataCRC) +
          (r.deleted ? " deleted" : "") +
          (Evidence.suspect(r, offset, limit()) ? " !" : "")
        );
      })
      .join("     "),
  );
  drawBytes();
}
function drawBytes() {
  if (!panel.open || !blockHeight) return;
  const w = leftMargin + columns * cellWidth,
    h = viewport.clientHeight;
  const top = viewport.scrollTop,
    dpr = window.devicePixelRatio || 1;
  grid.style.top = top + "px";
  grid.style.width = w + "px";
  grid.style.height = h + "px";
  grid.width = Math.round(w * dpr);
  grid.height = Math.round(h * dpr);
  const g = grid.getContext("2d"),
    gray = $("byteMode").value === "gray";
  g.scale(dpr, dpr);
  g.font = "12px monospace";
  g.textAlign = "center";
  for (
    let group = Math.floor(top / blockHeight);
    group * blockHeight < top + h;
    group++
  ) {
    const y = group * blockHeight - top,
      base = group * columns;
    g.fillStyle = "#91aabb";
    g.fillText(hex(base).padStart(4, "0"), leftMargin / 2, y + 16);
    for (let j = 0; j < columns; j++)
      g.fillText(
        "+" + j.toString(16).toUpperCase(),
        leftMargin + (j + 0.5) * cellWidth,
        y + 16,
      );
    rows.forEach((r, i) => {
      const line = y + headerHeight + i * rowHeight;
      if (line > h || line + rowHeight < 0) return;
      g.fillStyle = i === rev ? "#65e0cc" : "#adbec9";
      g.fillText("Rev " + (i + 1), leftMargin / 2, line + 18);
      if (r.error) {
        g.textAlign = "left";
        g.fillText(r.error, leftMargin + 6, line + 18);
        g.textAlign = "center";
        return;
      }
      for (let j = 0; j < columns; j++) {
        const b = base + j,
          x = leftMargin + j * cellWidth,
          v = r.values[b];
        if (v == null) {
          g.fillStyle = "#8495a3";
          g.fillText("—", x + cellWidth / 2, line + 18);
          continue;
        }
        const red = r.illegal[b] || r.gaps[b],
          amber = Math.abs(r.peak[b]) * 100 >= limit();
        g.fillStyle = gray
          ? "rgb(" + [v, v, v].join(",") + ")"
          : red
            ? "#672e38"
            : amber
              ? "#614524"
              : "#192e39";
        g.fillRect(x + 1, line + 1, cellWidth - 2, rowHeight - 2);
        if (!gray) {
          g.fillStyle = "#f1f6ff";
          g.fillText(hex(v), x + cellWidth / 2, line + 18);
        }
        if (red || amber) {
          g.fillStyle = red ? "#ff7179" : "#ffc054";
          g.fillRect(x + 2, line + 2, cellWidth - 4, 3);
          if (red && amber) {
            g.fillStyle = "#ffc054";
            g.fillRect(x + cellWidth / 2, line + 2, cellWidth / 2 - 2, 3);
          }
        }
        if (changed.has(b)) {
          g.fillStyle = "#cf96ff";
          g.fillRect(x + 2, line + rowHeight - 5, cellWidth - 4, 3);
        }
        if (b === offset) {
          g.strokeStyle = i === activeRev ? "#54ffe0" : "#92a7bb";
          g.lineWidth = i === activeRev ? 2 : 1;
          g.strokeRect(x + 1, line + 1, cellWidth - 2, rowHeight - 2);
        }
      }
    });
  }
}
function selectByte(i, b, scroll = true) {
  if (rows[i]?.values?.[b] == null) return;
  offset = b;
  activeRev = i;
  if (scroll) centerByte();
  showByte();
}
function seekByte(direction) {
  const end = +$("payloadOffset").max + 1;
  for (let n = 1; n <= end; n++) {
    const b = (offset + direction * n + end) % end;
    const i = rows.findIndex(
      (r) =>
        r.values?.[b] != null &&
        (changed.has(b)
          ? r.values[b] !== rows[rev].values[b]
          : Evidence.suspect(r, b, limit())),
    );
    if (i >= 0) return selectByte(i, b);
    if (changed.has(b)) return selectByte(rev, b);
  }
}
function goToPayload(q, start, b, event) {
  const s = q.m.sectors.find((s) => s.start === start);
  if (!s || b >= s.size) return;
  const j = s.data + b;
  if (event) setSelected(event - 1);
  else pick(time(q.m, q.m.starts[j]));
  frameRange(boundary(q.m, j), boundary(q.m, j + 1));
}
function resumePayload(q) {
  if (requestedByte?.token !== token || requestedByte.cyl !== cyl) return;
  const { start, b, event } = requestedByte;
  requestedByte = null;
  goToPayload(q, start, b, event);
}
$("openBytes").onclick = openBytes;
$("closeBytes").onclick = () => panel.close();
panel.onclose = () => {
  comparison?.terminate();
  comparison = null;
  rows = [];
};
$("byteMode").onchange = drawBytes;
$("sensitivity").onchange = () => refreshBytes();
$("payloadOffset").onchange = (e) => {
  const b = clamp(Math.trunc(+e.target.value), 0, +e.target.max);
  selectByte(
    rows[activeRev].values[b] != null
      ? activeRev
      : rows.findIndex((r) => r.values?.[b] != null),
    b,
  );
};
$("prevFlag").onclick = () => seekByte(-1);
$("nextFlag").onclick = () => seekByte(1);
viewport.onscroll = drawBytes;
new ResizeObserver(() => {
  if (panel.open && rows.length) refreshBytes();
}).observe(viewport);
grid.onclick = (e) => {
  const y = e.offsetY + viewport.scrollTop;
  const i = Math.floor(((y % blockHeight) - headerHeight) / rowHeight);
  const j = Math.floor((e.offsetX - leftMargin) / cellWidth);
  if (j >= 0 && j < columns)
    selectByte(i, Math.floor(y / blockHeight) * columns + j, false);
};
$("inspectPayload").onclick = () => {
  const q = decoded.get(cyl);
  const { start, event: events } = rows[activeRev];
  const event = events[offset];
  panel.close();
  if (activeRev === rev) return goToPayload(q, s.start, offset, event);
  rev = activeRev;
  loadView();
  requestedByte = { token, cyl, start, b: offset, event };
};
