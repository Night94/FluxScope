importScripts("mfm.js");
onmessage = ({ data: { times, tickNs, rate } }) => {
  try {
    const result = MFM.decode(times, tickNs, rate);
    postMessage(
      result,
      Object.values(result)
        .filter(ArrayBuffer.isView)
        .map((a) => a.buffer),
    );
  } catch (error) {
    postMessage({ error: error.message });
  }
};
