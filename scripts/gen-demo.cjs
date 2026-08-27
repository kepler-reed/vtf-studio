// Generate a nice demo gradient VTF (DXT5, multi-mip) for public/demo.vtf
const fs = require('fs');
const path = require('path');

const W = 256, H = 256, MIPS = 9;
const ImageFormat = { DXT5: 15 };

// --- build header (7.4) ---
function header(width, height, fmt, mips, flags) {
  const buf = Buffer.alloc(80);
  let o = 0;
  buf.write('VTF\0', o); o += 4;
  buf.writeUInt32LE(7, o); o += 4;
  buf.writeUInt32LE(4, o); o += 4;
  buf.writeUInt32LE(80, o); o += 4;
  buf.writeUInt16LE(width, o); o += 2;
  buf.writeUInt16LE(height, o); o += 2;
  buf.writeUInt32LE(flags >>> 0, o); o += 4;
  buf.writeUInt16LE(1, o); o += 2;   // frames
  buf.writeUInt16LE(0, o); o += 2;   // startframe
  o += 4;                            // padding0
  buf.writeFloatLE(0.4, o); buf.writeFloatLE(0.6, o + 4); buf.writeFloatLE(0.8, o + 8); o += 12;
  o += 4;                            // padding1
  buf.writeFloatLE(1.0, o); o += 4;  // bumpscale
  buf.writeUInt32LE(fmt, o); o += 4;
  buf.writeUInt8(mips, o); o += 1;
  buf.writeUInt32LE(1, o); o += 4;   // lowres format RGBA
  buf.writeUInt8(1, o); o += 1;      // lowres w
  buf.writeUInt8(1, o); o += 1;      // lowres h
  buf.writeUInt16LE(1, o); o += 2;   // depth
  o += 3;                            // padding2
  buf.writeUInt32LE(0, o); o += 4;   // resourceCount
  return buf;
}

function pack565(r, g, b) { return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3); }

// encode a WxH image (full 32-bit color) into DXT5 blocks
function encodeDXT5(w, h, colorFn) {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4);
  const out = Buffer.alloc(bw * bh * 16);
  let o = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      // average the 4x4 (clamped) block for a representative color -> nicer gradient
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) {
        const x = Math.min(bx * 4 + xx, w - 1), y = Math.min(by * 4 + yy, h - 1);
        const c = colorFn(x, y);
        r += c[0]; g += c[1]; b += c[2]; a += c[3]; n++;
      }
      r = r / n | 0; g = g / n | 0; b = b / n | 0; a = a / n | 0;
      const c0 = pack565(r, g, b);
      // choose a slightly different c1 so mode is 4-color
      const c1 = pack565(Math.min(r + 20, 255), Math.min(g + 10, 255), Math.min(b + 5, 255));
      out[o] = a; out[o + 1] = a;     // alpha endpoints equal, all indices 0 -> flat alpha
      out.writeUInt32LE(0, o + 2); out.writeUInt16LE(0, o + 6);
      out.writeUInt16LE(c0, o + 8);
      out.writeUInt16LE(c1, o + 10);
      out.writeUInt32LE(0, o + 12);   // all color idx 0 -> c0
      o += 16;
    }
  }
  return out;
}

// classic Valve-style gradient: hue across X, brightness across Y
const hsv2rgb = (h, s, v) => {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r, g, b;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
};
const colorFn = (x, y) => {
  const hue = (x / W) * 360;
  const val = 0.35 + 0.65 * (y / H);
  const [r, g, b] = hsv2rgb(hue, 0.85, val);
  return [r, g, b, 200];
};

const headerBuf = header(W, H, ImageFormat.DXT5, MIPS, 0x0000);
const parts = [headerBuf];
let mw = W, mh = H;
const mipData = [];
for (let m = 0; m < MIPS; m++) {
  mipData.push(encodeDXT5(mw, mh, colorFn));
  mw = Math.max(mw >> 1, 1);
  mh = Math.max(mh >> 1, 1);
}
// VTF stores mips SMALLEST-first (1x1 at offset 0, full-size LAST)
parts.push(...mipData.reverse());
const final = Buffer.concat(parts);
const out = path.resolve(__dirname, '../public/demo.vtf');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, final);
console.log('wrote', out, final.length, 'bytes');
