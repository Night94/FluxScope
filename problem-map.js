"use strict";
const ProblemMap = (() => {
  const colors = [
    "#295953",
    "#ff785f",
    "#c68aff",
    "#ffe148",
    "#425068",
    "#ff785f",
  ];
  const rgbColors = colors.map(rgb);
  function rgb(color) {
    return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  }
  const pending = "#454037",
    blank = "#142532";
  const pendingColor = rgb(pending),
    blankColor = rgb(blank);
  let job = null,
    active = null,
    queue = [],
    done = 0,
    errors = 0;
  function status() {
    if (mode !== "issues") return;
    const count = [...decoded.values()].filter((q) => q.count).length;
    const progress =
      done < count
        ? "Checking " + done + " / " + count + " tracks"
        : disk.revs === 1
          ? "Single revolution"
          : "Compared " + disk.revs + " revolutions";
    put(
      "issueProgress",
      progress + (errors ? " · " + errors + " unavailable reads" : ""),
    );
  }
  function cancel() {
    job?.terminate();
    job = null;
    active = null;
    queue = [];
    done = errors = 0;
  }
  function enqueue(q) {
    if (mode !== "issues" || !q?.count || q.issueState) return;
    q.issueState = "pending";
    queue.push(q);
    run();
  }
  function run() {
    if (active || !queue.length) return;
    const q = (active = queue.shift());
    const spans = q.m?.bits ? Issues.begin(q, Evidence) : [];
    function finish(result) {
      if (q !== active) return;
      q.evidence = result;
      q.issueState = "ready";
      active = null;
      done++;
      status();
      if (decoded.get(cyl) === q && mode === "issues") details(q);
      renderSoon();
      if (queue.length) setTimeout(run, 0);
      else {
        job?.terminate();
        job = null;
      }
    }
    if (!spans.length || disk.revs === 1 || !spans.some((s) => s.id)) {
      finish(spans);
      return;
    }
    const task = (job ??= new Worker("issues-worker.js"));
    const track = disk.tracks.get(q.cylinder * 2 + head);
    const peers = Array.from({ length: disk.revs }, (_, i) => i).filter(
      (i) => i !== rev,
    );
    let next = 0;
    function send() {
      if (task !== job || active !== q) return;
      const i = peers[next++];
      let peer;
      try {
        peer = decodeTrack(disk, track, i);
      } catch {
        peer = null;
      }
      const last = next === peers.length;
      const request = {
        reference: next === 1 ? spans : null,
        rate: +$("rate").value,
        last,
      };
      if (peer?.count) {
        request.track = { times: peer.times, tickNs: peer.tickNs };
      } else errors++;
      task.postMessage(request, peer?.count ? [peer.times.buffer] : []);
    }
    task.onmessage = ({ data }) => {
      if (task !== job || active !== q) return;
      if (data.error) errors++;
      if (data.result) finish(data.result);
      else send();
    };
    task.onerror = () => {
      if (task !== job) return;
      job.terminate();
      job = null;
      errors++;
      finish(spans);
    };
    send();
  }
  function activate() {
    if (mode === "issues") {
      for (const q of decoded.values()) if (q.m) enqueue(q);
      status();
    } else if (job || queue.length) {
      cancel();
      for (const q of decoded.values()) {
        if (q.issueState === "pending") delete q.issueState;
        if (q.issueState === "ready") done++;
      }
    }
  }
  function prepare(q) {
    if (!q?.evidence) return null;
    if (q.mapLimit !== limit()) {
      Issues.classify(q.evidence, limit(), Evidence);
      q.mapLimit = limit();
      const geometry = GrayMap.track(q.m);
      q.problems = q.evidence.map((s, i) => ({
        ...geometry[i],
        codes: s.codes,
      }));
      q.flags = [];
      for (const s of q.problems) {
        for (let i = 0; i < s.codes.length; i++) {
          const code = s.codes[i];
          if (!(code & 3)) continue;
          let end = i + 1;
          while (end < s.codes.length && s.codes[end] === code) end++;
          q.flags.push({ s, i, end, code });
          i = end - 1;
        }
      }
    }
    return q.problems;
  }
  function sample(spans, t) {
    if (!spans) return pendingColor;
    let lo = 0,
      hi = spans.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (spans[mid].end <= t) lo = mid + 1;
      else hi = mid;
    }
    const s = spans[lo];
    if (!s || t < s.start) return blankColor;
    const i = lowerBound(s.edges, t);
    return rgbColors[s.codes[s.edges[i] === t ? i : i - 1]];
  }
  // Enlarge isolated subpixel flags only at overview scale.
  function markers(L) {
    ctx.save();
    for (const [c, q] of decoded) {
      const r = radius(c) * L.scale;
      if (!q.flags?.length || (TAU * r * 16 * q.m.nominal) / q.period >= 4)
        continue;
      const width = clamp(L.step * L.scale * 0.9, 4, 28);
      if (
        Math.abs(Math.hypot(L.w / 2 - L.cx, L.h / 2 - L.cy) - r) >
        Math.hypot(L.w, L.h) / 2 + width
      )
        continue;
      for (const { s, i, end, code } of q.flags) {
        const a = (TAU * s.edges[i]) / q.period - Math.PI / 2,
          z = (TAU * s.edges[end]) / q.period - Math.PI / 2;
        const d = Math.max(0, (4 / r - (z - a)) / 2);
        ctx.strokeStyle = colors[code];
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(L.cx, L.cy, r, a - d, z + d);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  // Use the same minimum hit area as the enlarged arcs, including near index.
  function snap(p) {
    const { L } = p;
    let best = Infinity,
      hit = null;
    for (const [c, q] of decoded) {
      if (!q.flags?.length) continue;
      const r = radius(c) * L.scale,
        radial = Math.abs(r - p.r * L.scale);
      if (
        radial > clamp(L.step * L.scale * 0.9, 4, 28) / 2 ||
        (TAU * r * 16 * q.m.nominal) / q.period >= 4
      )
        continue;
      for (const { s, i, end } of q.flags) {
        const a = s.edges[i] / q.period,
          z = s.edges[end] / q.period;
        const delta = ((p.a - (a + z) / 2 + 1.5) % 1) - 0.5;
        if (Math.abs(delta) > Math.max(2 / (TAU * r), (z - a) / 2)) continue;
        const distance =
          radial + Math.max(0, Math.abs(delta) - (z - a) / 2) * TAU * r;
        if (distance >= best) continue;
        best = distance;
        const j = clamp(lowerBound(s.edges, p.a * q.period) - 1, i, end - 1);
        hit = [c, (s.edges[j] + s.edges[j + 1]) / (2 * q.period)];
      }
    }
    return hit;
  }
  function describe(q, s, b) {
    if (!q.evidence) return "Checking revolutions…";
    const row = q.evidence.find((r) => r.data === s.data);
    if (!row) return "No payload evidence";
    const reasons = [];
    if (row.illegal[b]) reasons.push("illegal clock");
    if (row.gaps[b]) reasons.push("illegal spacing");
    if (Math.abs(row.peak[b]) * 100 >= limit()) reasons.push("timing outlier");
    if (row.diff[b]) reasons.push("different values");
    if (row.reads[b] < 2) reasons.push("unmatched");
    return (
      "Byte " +
      b +
      " · " +
      row.reads[b] +
      "/" +
      disk.revs +
      " reads · " +
      (reasons.join(", ") || "agree")
    );
  }
  return {
    activate,
    cancel,
    enqueue,
    prepare,
    sample,
    markers,
    snap,
    describe,
  };
})();
$("issueLimit").replaceChildren(
  ...[...$("sensitivity").options].map((o) => new Option(o.text, o.value)),
);
$("issueLimit").value = $("sensitivity").value;
$("issueLimit").onchange = () => {
  $("sensitivity").value = $("issueLimit").value;
  if (mode === "issues") details(decoded.get(cyl));
  renderSoon();
};
$("sensitivity").addEventListener("change", () => {
  $("issueLimit").value = $("sensitivity").value;
  if (mode === "issues") details(decoded.get(cyl));
  renderSoon();
});
