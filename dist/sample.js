function sample(track, rev) {
  const events = [];
  let cell = 0,
    prev = 0,
    last = 0;
  function word(v) {
    for (let i = 15; i >= 0; i--) {
      prev = (v >> i) & 1;
      cell++;
      if (prev) events.push(cell * 80 + Math.round(4 * Math.sin(cell + rev)));
    }
  }
  function byte(v) {
    let w = 0;
    for (let i = 7; i >= 0; i--) {
      const bit = (v >> i) & 1;
      w = w * 4 + 2 * Number(!prev && !bit) + bit;
      prev = bit;
    }
    word(w);
  }
  function block(bytes, bad) {
    for (let i = 0; i < 12; i++) byte(0);
    for (let i = 0; i < 3; i++) word(0x4489);
    bytes.forEach((value, i) => {
      // The first demo track has a repeatable suspect sector for comparison.
      if (bytes[0] !== 251 || track.id !== 0 || bytes[1] !== 6)
        return byte(value);
      if (i === 49 && rev === 0) events.push((cell + 1) * 80);
      if (i === 97 && rev === 1) {
        byte(value);
        events[events.length - 1] += 33;
        return;
      }
      byte(i === 145 && rev === 2 ? value ^ 16 : value);
    });
    const crc = MFM.crc([161, 161, 161, ...bytes]) ^ Number(bad);
    byte(crc >> 8);
    byte(crc & 255);
  }
  for (let r = 1; r <= 9; r++) {
    for (let i = 0; i < 60; i++) byte(78);
    block([254, track.cyl, track.head, r, 2], r === 4 && track.cyl % 7 === 0);
    for (let i = 0; i < 22; i++) byte(78);
    block(
      [
        r === 9 ? 248 : 251,
        ...Array.from({ length: 512 }, (_, i) => (i + r) & 255),
      ],
      r === 6 && track.cyl % 4 === 0,
    );
  }
  while (cell < 99984) byte(78);
  const times = Float64Array.from(events),
    intervals = times.map((t) => {
      const gap = t - last;
      last = t;
      return gap;
    });
  return { times, intervals };
}
