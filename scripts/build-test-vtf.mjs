// Reference VTF WRITER used only as a test oracle. Builds a valid VTF 7.4/7.2
// header per the VTFFormat.h spec, so the parser+decoder can be validated
// independently of any external generator.
import fs from 'fs';

export function header7_4(width, height, fmt, mips, extra) {
  const big = extra?.big || { frames: 1, depth: 1, flags: 0, reflectivity: [0.4, 0.6, 0.8], bumpscale: 1.0 };
  const versionMajor = extra?.major ?? 7;
  const versionMinor = extra?.minor ?? 4;
  const mipCount = mips ?? 1;
  const frameCount = big.frames ?? 1;
  const depth = big.depth ?? 1;
  const resourceCount = extra?.resourceCount ?? 0;

  // ---- header layout per VTFFormat.h ----
  let o = 0;
  const baseSize = 80; // 7.4 typical header; we write fields up to 68 then pad to 80
  const buf = Buffer.alloc(baseSize);
  buf.write('VTF\0', o, 'ascii'); o += 4;
  buf.writeUInt32LE(versionMajor, o); o += 4;
  buf.writeUInt32LE(versionMinor, o); o += 4;
  buf.writeUInt32LE(80, o); o += 4; // headerSize
  buf.writeUInt16LE(width, o); o += 2;
  buf.writeUInt16LE(height, o); o += 2;
  buf.writeUInt32LE(big.flags >>> 0, o); o += 4;
  buf.writeUInt16LE(frameCount, o); o += 2;
  buf.writeUInt16LE(0, o); o += 2; // startframe
  o += 4; // padding0
  buf.writeFloatLE(big.reflectivity[0], o); buf.writeFloatLE(big.reflectivity[1], o + 4); buf.writeFloatLE(big.reflectivity[2], o + 8); o += 12;
  o += 4; // padding1
  buf.writeFloatLE(big.bumpscale, o); o += 4;
  buf.writeUInt32LE(fmt, o); o += 4;
  buf.writeUInt8(mipCount, o); o += 1;
  buf.writeUInt32LE(0, o); o += 4; // lowres format (dummy)
  buf.writeUInt8(16, o); o += 1; // lowres width
  buf.writeUInt8(16, o); o += 1; // lowres height
  if (versionMajor === 7 && versionMinor >= 2) {
    buf.writeUInt16LE(depth, o); o += 2;
  }
  if (versionMajor === 7 && versionMinor >= 3) {
    o += 3; // padding2[3]
    buf.writeUInt32LE(resourceCount, o); o += 4;
  }
  // pad rest (to 80) stays zero
  const imageDataOffset = 80;
  return { buf, imageDataOffset };
}

export function encodeDXT1Blocks(rgba, w, h) {
  const bw = Math.max(Math.ceil(w / 4), 1), bh = Math.max(Math.ceil(h / 4), 1);
  const out = Buffer.alloc(bw * bh * 8);
  let O = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const x0 = bx * 4, y0 = by * 4;
      const i = (Math.min(y0, h - 1) * w + Math.min(x0, w - 1)) * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      const c0 = pack565(r, g, b);
      const c1 = pack565(Math.min(r + 16, 255), Math.min(g + 16, 255), Math.min(b + 16, 255));
      out.writeUInt16LE(c0, O);
      out.writeUInt16LE(c1, O + 2);
      out.writeUInt32LE(0, O + 4); // all indices 0 -> exact color0
      O += 8;
    }
  }
  return out;
}
export function pack565(r, g, b) {
  return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
}
