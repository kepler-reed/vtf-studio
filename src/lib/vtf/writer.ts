// VTF writer + PNG export. Encodes RGBA source into a .vtf file (7.4) or .png.
import { ImageFormat, getImageFormatInfo } from './formats';
import { genMipChain, compressBC1, compressBC3 } from './encoder';

export interface VTFWriteOptions {
  format: number;
  generateMips: boolean;
  mipCount?: number;
  version?: [number, number];
  flags?: number;
}

export function rgbaToRaw(rgba: Uint8Array, w: number, h: number, fmt: number): Uint8Array {
  const info = getImageFormatInfo(fmt);
  if (info.isCompressed) throw new Error(`rgbaToRaw called for compressed format ${info.name}`);
  const out = new Uint8Array(w * h * info.bytesPerPixel);
  const dv = new DataView(out.buffer);
  let r = 0, d = 0;
  switch (fmt) {
    case ImageFormat.RGBA8888: out.set(rgba); return out;
    case ImageFormat.ABGR8888:
      for (let i = 0; i < w * h; i++, r += 4, d += 4) { out[d] = rgba[r + 3]; out[d + 1] = rgba[r + 2]; out[d + 2] = rgba[r + 1]; out[d + 3] = rgba[r]; }
      return out;
    case ImageFormat.BGRA8888:
      for (let i = 0; i < w * h; i++, r += 4, d += 4) { out[d] = rgba[r + 2]; out[d + 1] = rgba[r + 1]; out[d + 2] = rgba[r]; out[d + 3] = rgba[r + 3]; }
      return out;
    case ImageFormat.BGRX8888:
      for (let i = 0; i < w * h; i++, r += 4, d += 4) { out[d] = rgba[r + 2]; out[d + 1] = rgba[r + 1]; out[d + 2] = rgba[r]; out[d + 3] = 255; }
      return out;
    case ImageFormat.ARGB8888:
      for (let i = 0; i < w * h; i++, r += 4, d += 4) { out[d] = rgba[r + 3]; out[d + 1] = rgba[r]; out[d + 2] = rgba[r + 1]; out[d + 3] = rgba[r + 2]; }
      return out;
    case ImageFormat.RGB888:
      for (let i = 0; i < w * h; i++, r += 4, d += 3) { out[d] = rgba[r]; out[d + 1] = rgba[r + 1]; out[d + 2] = rgba[r + 2]; }
      return out;
    case ImageFormat.BGR888:
      for (let i = 0; i < w * h; i++, r += 4, d += 3) { out[d] = rgba[r + 2]; out[d + 1] = rgba[r + 1]; out[d + 2] = rgba[r]; }
      return out;
    case ImageFormat.RGB565:
      for (let i = 0; i < w * h; i++, r += 4, d += 2) { const v = (rgba[r] >> 3) << 11 | (rgba[r + 1] >> 2) << 5 | (rgba[r + 2] >> 3); dv.setUint16(d, v, true); }
      return out;
    case ImageFormat.BGR565:
      for (let i = 0; i < w * h; i++, r += 4, d += 2) { const v = (rgba[r + 2] >> 3) << 11 | (rgba[r + 1] >> 2) << 5 | (rgba[r] >> 3); dv.setUint16(d, v, true); }
      return out;
    case ImageFormat.I8:
      for (let i = 0; i < w * h; i++, r += 4, d++) { out[d] = (rgba[r] * 77 + rgba[r + 1] * 150 + rgba[r + 2] * 29) >> 8; }
      return out;
    case ImageFormat.A8:
      for (let i = 0; i < w * h; i++, r += 4, d++) { out[d] = rgba[r + 3]; }
      return out;
    case ImageFormat.IA88:
      for (let i = 0; i < w * h; i++, r += 4, d += 2) { out[d] = (rgba[r] * 77 + rgba[r + 1] * 150 + rgba[r + 2] * 29) >> 8; out[d + 1] = rgba[r + 3]; }
      return out;
    case ImageFormat.BGRA4444:
      for (let i = 0; i < w * h; i++, r += 4, d += 2) { const v = (rgba[r + 3] >> 4) << 12 | (rgba[r] >> 4) << 8 | (rgba[r + 1] >> 4) << 4 | (rgba[r + 2] >> 4); dv.setUint16(d, v, true); }
      return out;
    case ImageFormat.BGRA5551:
      for (let i = 0; i < w * h; i++, r += 4, d += 2) { const v = (rgba[r + 3] >> 7) << 15 | (rgba[r] >> 3) << 10 | (rgba[r + 1] >> 3) << 5 | (rgba[r + 2] >> 3); dv.setUint16(d, v, true); }
      return out;
    default:
      throw new Error(`Export to raw format ${getImageFormatInfo(fmt).name} not implemented`);
  }
}

export function buildVTF(rgba: Uint8Array, width: number, height: number, opts: VTFWriteOptions): Uint8Array {
  const fmt = opts.format;
  const version = opts.version ?? [7, 4];
  const [major, minor] = version;
  const flags = opts.flags ?? 0;

  const chain = opts.generateMips
    ? genMipChain(rgba, width, height, opts.mipCount)
    : [{ data: rgba, w: width, h: height }];
  const mipCount = chain.length;

  // VTF stores the mip chain SMALLEST-first (1x1 at offset 0, full-size last),
  // matching VTFLib's ComputeDataOffset. Reverse before writing.
  const revChain = mipCount > 1 ? [...chain].reverse() : chain;
  const parts: Uint8Array[] = [];
  for (const mip of revChain) parts.push(encodeMip(mip.data, mip.w, mip.h, fmt));
  let imgLen = 0;
  for (const p of parts) imgLen += p.length;
  const imgData = new Uint8Array(imgLen);
  let off = 0;
  for (const p of parts) { imgData.set(p, off); off += p.length; }

  const headerSize = 80;
  const hdr = new Uint8Array(headerSize);
  const dv = new DataView(hdr.buffer);
  let o = 0;
  hdr[0] = 0x56; hdr[1] = 0x54; hdr[2] = 0x46; hdr[3] = 0x00;
  o += 4;
  dv.setUint32(o, major, true); o += 4;
  dv.setUint32(o, minor, true); o += 4;
  dv.setUint32(o, headerSize, true); o += 4;
  dv.setUint16(o, width, true); o += 2;
  dv.setUint16(o, height, true); o += 2;
  dv.setUint32(o, flags >>> 0, true); o += 4;
  dv.setUint16(o, 1, true); o += 2;
  dv.setUint16(o, 0, true); o += 2;
  o += 4;
  let rs = 0, gs = 0, bs = 0, n = 0;
  for (let i = 0; i < width * height * 4; i += 4) { rs += rgba[i]; gs += rgba[i + 1]; bs += rgba[i + 2]; n++; }
  dv.setFloat32(o, rs / n / 255, true);
  dv.setFloat32(o + 4, gs / n / 255, true);
  dv.setFloat32(o + 8, bs / n / 255, true);
  o += 12;
  o += 4;
  dv.setFloat32(o, 1.0, true); o += 4;
  dv.setUint32(o, fmt, true); o += 4;
  hdr[o] = mipCount; o += 1;
  dv.setUint32(o, ImageFormat.RGBA8888, true); o += 4;
  const tw = Math.min(16, width), th = Math.min(16, height);
  hdr[o] = tw; o += 1;
  hdr[o] = th; o += 1;
  dv.setUint16(o, 1, true); o += 2;
  o += 3;
  dv.setUint32(o, 0, true); o += 4;

  const out = new Uint8Array(headerSize + imgData.length);
  out.set(hdr, 0);
  out.set(imgData, headerSize);
  return out;
}

function encodeMip(rgba: Uint8Array, w: number, h: number, fmt: number): Uint8Array {
  const info = getImageFormatInfo(fmt);
  if (!info.isCompressed) return rgbaToRaw(rgba, w, h, fmt);
  switch (fmt) {
    case ImageFormat.DXT1: return compressBC1(rgba, w, h, false);
    case ImageFormat.DXT1_ONEBITALPHA: return compressBC1(rgba, w, h, true);
    case ImageFormat.DXT5: return compressBC3(rgba, w, h);
    default: throw new Error(`Compressed export format not implemented: ${info.name}`);
  }
}

// ---- PNG export (no deps, stored DEFLATE) ----
export function rgbaToPNG(rgba: Uint8Array, w: number, h: number): Uint8Array {
  const stride = w * 4;
  const raw = new Uint8Array(h * (stride + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  return buildPNG(w, h, zlibStored(raw));
}

function zlibStored(data: Uint8Array): Uint8Array {
  const MAX = 65535;
  const hdr = new Uint8Array([0x78, 0x9c]);
  const nBlocks = Math.ceil(data.length / MAX);
  const chunks: Uint8Array[] = [hdr];
  let off = 0;
  for (let i = 0; i < nBlocks; i++) {
    const len = Math.min(MAX, data.length - off);
    const bh = new Uint8Array(5);
    bh[0] = i === nBlocks - 1 ? 1 : 0;
    bh[1] = len & 0xff; bh[2] = (len >> 8) & 0xff;
    bh[3] = (~len) & 0xff; bh[4] = ((~len) >> 8) & 0xff;
    chunks.push(bh, data.subarray(off, off + len));
    off += len;
  }
  const a = adler32(data);
  chunks.push(new Uint8Array([(a >> 24) & 0xff, (a >> 16) & 0xff, (a >> 8) & 0xff, a & 0xff]));
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

function adler32(data: Uint8Array): number {
  let a = 1, b = 0;
  for (let i = 0; i < data.length; i++) { a = (a + data[i]) % 65521; b = (b + a) % 65521; }
  return (b << 16) | a;
}

function buildPNG(w: number, h: number, idat: Uint8Array): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w, false); // PNG is big-endian
  dv.setUint32(4, h, false);
  ihdr[8] = 8; ihdr[9] = 6;
  const out: Uint8Array[] = [sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', new Uint8Array(0))];
  let total = 0;
  for (const c of out) total += c.length;
  const buf = new Uint8Array(total);
  let o = 0;
  for (const c of out) { buf.set(c, o); o += c.length; }
  return buf;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false); // also big-endian per PNG chunk spec
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(type, data) >>> 0, false);
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(type: string, data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < 4; i++) c = CRC_TABLE[(c ^ type.charCodeAt(i)) & 0xff] ^ (c >>> 8);
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return c ^ 0xffffffff;
}
