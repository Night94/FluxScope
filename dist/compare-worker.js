importScripts("mfm.js", "evidence.js");
onmessage = ({ data: { times, tickNs, rate, id } }) => {
  try {
    const m = MFM.decode(times, tickNs, rate);
    const sector = Evidence.match(m, id);
    postMessage(
      sector.error ? sector : Evidence.measure({ m, times, tickNs }, sector),
    );
  } catch (e) {
    postMessage({ error: e.message });
  }
};
