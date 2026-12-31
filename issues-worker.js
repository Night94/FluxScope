importScripts("mfm.js", "evidence.js", "issues.js");
let spans;
onmessage = ({ data: { reference, track, rate, last } }) => {
  try {
    if (reference) spans = reference;
    if (track) {
      const { times, tickNs } = track;
      const m = MFM.decode(times, tickNs, rate);
      if (!m.bits) throw Error("No decoded cells");
      Issues.merge(spans, { times, tickNs, m }, Evidence);
    }
    postMessage({ result: last ? spans : null });
  } catch (error) {
    postMessage({ error: error.message, result: last ? spans : null });
  }
};
