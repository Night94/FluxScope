# FluxScope

**[Try the live demo](https://night94.github.io/FluxScope/)** — Explore a sample disk or open your own SCP file in your browser. No installation required.

The **Demo** menu starts on a synthetic disk. Select **flux.scp · 66 MiB** to download a real capture with five revolutions. Try cylinder 2 on side 0 and select sector 1. Its header records logical cylinder 1 because the drive stepped twice per cylinder. Switch back to **Synthetic disk** to explore controlled read errors. **Open SCP** reads your own file locally.

Browser-local microscope for standard 16-bit SuperCard Pro floppy flux captures.
Run start.bat with Node.js 22+ installed, or serve dist over HTTP for worker support.
The launcher binds to 127.0.0.1:8361 and serves local application files. Captures stay in browser memory.

- Fit, pan and cursor-anchored zoom from whole disk to exact radial flux marks.
- Inspect a captured cylinder, side and revolution.
- Inspect time since index, preceding transition interval, measured RPM and interval histogram.
- Low zoom uses angular aggregation; high zoom draws each recorded event.
- SCP header, checksum, offset table, big-endian words and overflow handling.

The map reconstructs angular position from elapsed time and index period, assuming uniform rotation.
It is not a measurement of analog amplitude, exact magnetic domain boundaries, or absolute track radius.
This version supports standard paired cylinder/head SCP numbering; unusual single-sided half-track layouts and extended media are not interpreted.

Parser test: node tests/scp.test.cjs
Format reference: https://www.cbmstuff.com/downloads/scp/scp_image_specs.txt

## IBM MFM inspection

Use Auto or choose an effective rate in kbps. Select a physical cylinder, side and revolution, then choose a recovered R value. Duplicate IDs appear in capture order. CHRN is the on-disk cylinder, head, record and size code. Byte 0 is the first payload byte. Bit 0 is the most significant data bit of the current byte. Transition numbers start at 1. Click the measured row to snap to an event or click another row to select a reconstructed position. The transition panel follows the nearest event even for a zero cell.

The demo contains synthetic sectors on cylinders 0–63 and illustrative raw tracks beyond. Try cylinder 0 sectors 4 and 6 for separate CRC failures and 9 for deleted data. Sector layout varies valid colors by R. CRC mode uses teal for passing sectors. Violet indicates missing-clock sync. In the channel row blue denotes clock, mint data and coral suspect encoding. The timing view scales absolute prediction error from zero to one third of a channel period. The deviation row shows signed residuals with a half-cell range in each direction.

## Decoder

dist/worker.js analyzes one track at a time. dist/mfm.js estimates a nominal rate from sampled interval residuals and tracks phase and frequency. Each track/revolution retains its measured times in SCP ticks. For event i, cell[i] identifies its channel cell, ideal[i] gives the predicted tick and times[i] minus ideal[i] is the signed residual. Intermediate cells interpolate the recovered anchors. No event is assigned to a zero. flags uses masks 1 for suspect timing, 2 for illegal clock and 4 for intentional missing clock. starts[b] addresses the first clock cell for values[b]. Logical bit j maps to cells starts[b]+2*j and the following data cell. Sector and field byte ranges are half open. CRC-16 uses polynomial 0x1021, initial 0xffff and includes three A1 bytes. ID and data checks are independent.

Alignment without a sync is speculative. Damage can shift alignment or obscure a mark. Unknown-size orphan payloads extend to the next mark or capture end with unverified CRC. Sectors crossing index may appear as fragments. Reconstruction stops at two million cells per track to bound allocations. Each revolution is independent. No repair or cross-revolution merging occurs.

Run node --test tests/*.cjs with Node.js 24. Run zip.bat for a timestamped project archive. The server restarts only a matching instance for this directory. Other listeners on 8361 cause startup to fail.


## Sector bytes and revolution comparison

Choose a sector with data, then **Inspect sector bytes**. Each group shows 16 payload bytes with one row per revolution. The current revolution has a mint label. Select any cell to compare that offset, then use **Inspect peak in timeline** to follow the largest absolute timing residual within that byte on the chosen revolution. The selectable grayscale display assigns each byte v the exact RGB value (v,v,v) in the cell interior. Offsets in the grid are hexadecimal. The numeric jump accepts decimal offsets.

Red marks illegal MFM clocks or invalid transition spacing outside 2–4 channel periods. The invalid interval is attributed to the byte containing its ending event and any bytes it crosses. Amber marks an absolute measured-minus-predicted residual at or above the selected percentage of nominal channel period T. Violet underlines differing values. The flag buttons cycle through the union of suspect and differing offsets. CRC failures alone do not mark individual bytes. Legal encoding can still conceal damage, and clock slips can make subsequent offsets unreliable.

Comparison uses the same physical track, unique matching CHRN and payload offset. The panel reports both CRC results, including bad IDs. Check those before trusting alignment. Missing, ambiguous and short reads stay visible. The comparison worker processes one additional track at a time. No voting, repairs or writes occur.

Try demo cylinder 0, side 0, R 6. Decimal byte 48 has an illegal clock on revolution 1, byte 96 has a timing outlier on revolution 2, and byte 144 differs on revolution 3 despite legal encoding.

## Whole-disk grayscale

Choose Color mapping → Grayscale · sector bytes to see all decoded sector payloads on the current side and revolution. Black is 0 and white is 255. At overview scale each pixel shows a duration-weighted average within its sector. Zoom to resolve single bytes. Blue marks gaps and regions without payload, including tracks awaiting decoding. Partial reads and failed CRCs are included. The selected track and event guides remain visible. Sector headers, CRC bytes and padding outside payloads are excluded.


## Suspect and differing bytes

Choose Color mapping → Suspect & differing bytes. The view covers all cylinders of the selected side. The selected revolution determines which payloads are mapped and their physical angles. A worker compares other revolutions by unique CHRN and byte offset, independent of angular jitter. Check the progress indicator before interpreting results. Dark brown tracks are pending.

- Coral shows an illegal clock, invalid gap or timing outlier on any matched read, including the selected one. The timing threshold is shared with the sector inspector.
- Violet shows at least two distinct values. Yellow means both suspect and different.
- Teal indicates at least two agreeing reads without a detected issue. Slate marks unflagged bytes lacking a second read. Dark blue indicates no mapped payload.
- A CRC failure alone does not flag individual bytes. Unmatched data can still carry suspect evidence. Missing captures, duplicate identifiers and truncated reads never substitute zero values. Agreement does not guarantee correctness.

Small flags are enlarged in the disk overview. Click one to select the corresponding byte, then choose Inspect sector bytes to review individual revolutions. Zoom for exact byte widths. Demo cylinder 0, side 0, sector 6 shows suspect bytes 48 and 96 and a difference at 144 (decimal).

