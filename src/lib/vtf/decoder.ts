import { ImageFormat } from './formats';

// Convert a half-float to full float (for RGBA16161616F)
function halfToFloat(h: number): number {
  const s = (h & 0x8000) >> 15;
  const e = (h & 0x7c00) >> 10;
  const m = h & 0x03ff;
  if (e === 0) {
    if (m === 0) return s ? -0 : 0;
    // subnormal
    const val = (m / 1024) * Math.pow(2, -14);
    return s ? -val : val;
  }
  if (e === 0x1f) return m ? NaN : (s ? -Infinity : Infinity);
  const val = Math.pow(2, e - 15) * (1 + m / 1024);
  return s ? -val : val;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

// ---- DXT decoders ----
function rgb565to888(x: number): [number, number, number] {
  const r = (x & 0xf800) >> 11;
  const g = (x & 0x07e0) >> 5;
  const b = x & 0x001f;
  return [(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)];
}

function interpColor(c0: [number, number, number], c1: [number, number, number], w: number, alpha = 255): [number, number, number, number] {
  return [
    clamp255(((2 - w) * c0[0] + w * c1[0]) / 2),
    clamp255(((2 - w) * c0[1] + w * c1[1]) / 2),
    clamp255(((2 - w) * c0[2] + w * c1[2]) / 2),
    alpha,
  ];
}

// Decompress DXT1 to RGBA. dst length = w*h*4.
export function decompressDXT1(src: Uint8Array, w: number, h: number, dst: Uint8Array, oneBitAlpha = false): void {
  let dstOff = 0;
  for (let by = 0; by < h; by += 4) {
    for (let bx = 0; bx < w; bx += 4) {
      const c0 = rgb565to888(src[dstOff + 1] * 256 + src[dstOff]);
      const c1 = rgb565to888(src[dstOff + 3] * 256 + src[dstOff + 2]);
      const colorTable: [number, number, number, number][] = [
        [c0[0], c0[1], c0[2], 255],
        [c1[0], c1[1], c1[2], 255],
      ];
      let c2: [number, number, number, number];
      let c3: [number, number, number, number];
      if (c0Compare(c0, c1) || oneBitAlpha) {
        const cb = interpColor(c0, c1, 1);
        c2 = cb;
        c3 = [0, 0, 0, 0]; // transparent
      } else {
        c2 = interpColor(c0, c1, 1);
        c3 = interpColor(c0, c1, 3);
      }
      colorTable.push(c2, c3);
      const bits = new DataView(src.buffer, src.byteOffset + dstOff + 4, 4).getUint32(0, true);
      for (let yy = 0; yy < 4; yy++) {
        for (let xx = 0; xx < 4; xx++) {
          const idx = (bits >> (2 * (yy * 4 + xx))) & 3;
          let px: [number, number, number, number];
          px = colorTable[idx];
          const x = bx + xx;
          const y = by + yy;
          if (x < w && y < h) {
            const p = (y * w + x) * 4;
            dst[p] = px[0]; dst[p + 1] = px[1]; dst[p + 2] = px[2]; dst[p + 3] = px[3];
          }
        }
      }
      dstOff += 8;
    }
  }
}

function c0Compare(a: [number, number, number], b: [number, number, number]): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

// Decompress DXT3 (explicit 4-bit alpha + block color)
export function decompressDXT3(src: Uint8Array, w: number, h: number, dst: Uint8Array): void {
  let dstOff = 0;
  for (let by = 0; by < h; by += 4) {
    for (let bx = 0; bx < w; bx += 4) {
      // alpha: 16 x 4bit
      let aBits = new DataView(src.buffer, src.byteOffset + dstOff, 8).getBigUint64(0, true);
      const c0 = rgb565to888(src[dstOff + 9] * 256 + src[dstOff + 8]);
      const c1 = rgb565to888(src[dstOff + 11] * 256 + src[dstOff + 10]);
      const c2 = interpColor(c0, c1, 1);
      const c3 = interpColor(c0, c1, 3);
      const colorTable = [[c0[0], c0[1], c0[2], 255], [c1[0], c1[1], c1[2], 255], c2, c3];
      const bits = new DataView(src.buffer, src.byteOffset + dstOff + 12, 4).getUint32(0, true);
      for (let yy = 0; yy < 4; yy++) {
        for (let xx = 0; xx < 4; xx++) {
          const alpha = Number((aBits >> BigInt(4 * (yy * 4 + xx))) & 0xFn) * 17;
          const idx = (bits >> (2 * (yy * 4 + xx))) & 3;
          const px = colorTable[idx];
          const x = bx + xx;
          const y = by + yy;
          if (x < w && y < h) {
            const p = (y * w + x) * 4;
            dst[p] = px[0]; dst[p + 1] = px[1]; dst[p + 2] = px[2]; dst[p + 3] = alpha;
          }
        }
      }
      dstOff += 16;
    }
  }
}

export function decompressDXT5(src: Uint8Array, w: number, h: number, dst: Uint8Array): void {
  let dstOff = 0;
  for (let by = 0; by < h; by += 4) {
    for (let bx = 0; bx < w; bx += 4) {
      const a0 = src[dstOff];
      const a1 = src[dstOff + 1];
      const i0 = a0;
      const i1 = a1;
      const at: number[] = [i0, i1];
      if (a0 > a1) {
        for (let i = 1; i <= 6; i++) at.push(((6 - i) * a0 + i * a1) / 6);
      } else {
        for (let i = 1; i <= 4; i++) at.push(((4 - i) * a0 + i * a1) / 4);
        at.push(0, 255);
      }
      // 48 bits of alpha indices
      let aBits0 = new DataView(src.buffer, src.byteOffset + dstOff + 2, 4).getUint32(0, true);
      let aBits1 = new DataView(src.buffer, src.byteOffset + dstOff + 6, 2).getUint16(0, true);
      let aBits = aBits0 + aBits1 * 4294967296; // combine into 48-bit
      const c0 = rgb565to888(src[dstOff + 9] * 256 + src[dstOff + 8]);
      const c1 = rgb565to888(src[dstOff + 11] * 256 + src[dstOff + 10]);
      const c2 = interpColor(c0, c1, 1);
      const c3 = interpColor(c0, c1, 3);
      const colorTable = [[c0[0], c0[1], c0[2], 255], [c1[0], c1[1], c1[2], 255], c2, c3];
      const bits = new DataView(src.buffer, src.byteOffset + dstOff + 12, 4).getUint32(0, true);
      for (let yy = 0; yy < 4; yy++) {
        for (let xx = 0; xx < 4; xx++) {
          const ai = (aBits >> (3 * (yy * 4 + xx))) & 7;
          const idx = (bits >> (2 * (yy * 4 + xx))) & 3;
          const px = colorTable[idx];
          const x = bx + xx;
          const y = by + yy;
          if (x < w && y < h) {
            const p = (y * w + x) * 4;
            dst[p] = px[0]; dst[p + 1] = px[1]; dst[p + 2] = px[2]; dst[p + 3] = clamp255(at[ai]);
          }
        }
      }
      dstOff += 16;
    }
  }
}

// ---- Raw (uncompressed) format decoders ----
export function decodeRaw(src: Uint8Array, w: number, h: number, fmt: number, dst: Uint8Array): void {
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  let si = 0;
  let di = 0;
  switch (fmt) {
    case ImageFormat.RGBA8888:
      dst.set(src.subarray(0, w * h * 4));
      break;
    case ImageFormat.ABGR8888:
      for (let i = 0; i < w * h; i++, si += 4, di += 4) {
        dst[di] = src[si + 3]; dst[di + 1] = src[si + 2]; dst[di + 2] = src[si + 1]; dst[di + 3] = src[si];
      }
      break;
    case ImageFormat.RGB888:
      for (let i = 0; i < w * h; i++, si += 3, di += 4) {
        dst[di] = src[si]; dst[di + 1] = src[si + 1]; dst[di + 2] = src[si + 2]; dst[di + 3] = 255;
      }
      break;
    case ImageFormat.BGR888:
      for (let i = 0; i < w * h; i++, si += 3, di += 4) {
        dst[di] = src[si + 2]; dst[di + 1] = src[si + 1]; dst[di + 2] = src[si]; dst[di + 3] = 255;
      }
      break;
    case ImageFormat.RGB565:
      for (let i = 0; i < w * h; i++, si += 2, di += 4) {
        const x = dv.getUint16(si, true);
        const c = rgb565to888(x);
        dst[di] = c[0]; dst[di + 1] = c[1]; dst[di + 2] = c[2]; dst[di + 3] = 255;
      }
      break;
    case ImageFormat.BGR565:
      for (let i = 0; i < w * h; i++, si += 2, di += 4) {
        const x = dv.getUint16(si, true);
        const c = rgb565to888(x);
        dst[di] = c[2]; dst[di + 1] = c[1]; dst[di + 2] = c[0]; dst[di + 3] = 255;
      }
      break;
    case ImageFormat.BGRA4444:
      for (let i = 0; i < w * h; i++, si += 2, di += 4) {
        const x = dv.getUint16(si, true);
        dst[di] = ((x & 0x0f00) >> 8) * 17;
        dst[di + 1] = ((x & 0x00f0) >> 4) * 17;
        dst[di + 2] = (x & 0x000f) * 17;
        dst[di + 3] = ((x & 0xf000) >> 12) * 17;
      }
      break;
    case ImageFormat.BGRA5551:
      for (let i = 0; i < w * h; i++, si += 2, di += 4) {
        const x = dv.getUint16(si, true);
        dst[di] = ((x >> 0) & 0x1f) << 3;
        dst[di + 1] = ((x >> 5) & 0x1f) << 3;
        dst[di + 2] = ((x >> 10) & 0x1f) << 3;
        dst[di + 3] = ((x >> 15) & 1) * 255;
      }
      break;
    case ImageFormat.BGRX5551:
      for (let i = 0; i < w * h; i++, si += 2, di += 4) {
        const x = dv.getUint16(si, true);
        dst[di] = ((x >> 0) & 0x1f) << 3;
        dst[di + 1] = ((x >> 5) & 0x1f) << 3;
        dst[di + 2] = ((x >> 10) & 0x1f) << 3;
        dst[di + 3] = 255;
      }
      break;
    case ImageFormat.ARGB8888:
      for (let i = 0; i < w * h; i++, si += 4, di += 4) {
        const a = src[si];
        dst[di] = src[si + 1]; dst[di + 1] = src[si + 2]; dst[di + 2] = src[si + 3]; dst[di + 3] = a;
      }
      break;
    case ImageFormat.BGRA8888:
      for (let i = 0; i < w * h; i++, si += 4, di += 4) {
        dst[di] = src[si + 2]; dst[di + 1] = src[si + 1]; dst[di + 2] = src[si]; dst[di + 3] = src[si + 3];
      }
      break;
    case ImageFormat.BGRX8888:
      // swizzle but set alpha 255
      for (let i = 0; i < w * h; i++, si += 4, di += 4) {
        dst[di] = src[si + 2]; dst[di + 1] = src[si + 1]; dst[di + 2] = src[si]; dst[di + 3] = 255;
      }
      break;
    case ImageFormat.I8:
      dst.fill(255);
      for (let i = 0; i < w * h; i++, si++, di += 4) {
        const v = src[si];
        dst[di] = v; dst[di + 1] = v; dst[di + 2] = v;
      }
      break;
    case ImageFormat.A8:
      dst.fill(255);
      for (let i = 0; i < w * h; i++, si++, di += 4) {
        dst[di + 3] = src[si];
      }
      break;
    case ImageFormat.IA88:
      for (let i = 0; i < w * h; i++, si += 2, di += 4) {
        const lum = src[si];
        const a = src[si + 1];
        dst[di] = lum; dst[di + 1] = lum; dst[di + 2] = lum; dst[di + 3] = a;
      }
      break;
    case ImageFormat.UV88:
      // DuDv map: U,R in first byte; V,G in second. Treat as grayscale-ish
      for (let i = 0; i < w * h; i++, si += 2, di += 4) {
        dst[di] = src[si]; dst[di + 1] = src[si + 1]; dst[di + 2] = 128; dst[di + 3] = 255;
      }
      break;
    case ImageFormat.UVWQ8888:
      for (let i = 0; i < w * h; i++, si += 4, di += 4) {
        dst[di] = src[si]; dst[di + 1] = src[si + 1]; dst[di + 2] = src[si + 2]; dst[di + 3] = src[si + 3];
      }
      break;
    case ImageFormat.UVLX8888:
      for (let i = 0; i < w * h; i++, si += 4, di += 4) {
        dst[di] = src[si]; dst[di + 1] = src[si + 1]; dst[di + 2] = src[si + 2]; dst[di + 3] = src[si + 3];
      }
      break;
    case ImageFormat.RGBA16161616F:
      for (let i = 0; i < w * h; i++, si += 8, di += 4) {
        dst[di] = clamp255(halfToFloat(dv.getUint16(si, true)) * 255);
        dst[di + 1] = clamp255(halfToFloat(dv.getUint16(si + 2, true)) * 255);
        dst[di + 2] = clamp255(halfToFloat(dv.getUint16(si + 4, true)) * 255);
        dst[di + 3] = clamp255(halfToFloat(dv.getUint16(si + 6, true)) * 255);
      }
      break;
    case ImageFormat.R32F:
      for (let i = 0; i < w * h; i++, si += 4, di += 4) {
        const v = clamp255(dv.getFloat32(si, true));
        dst[di] = v; dst[di + 1] = v; dst[di + 2] = v; dst[di + 3] = 255;
      }
      break;
    case ImageFormat.RGB323232F:
      for (let i = 0; i < w * h; i++, si += 12, di += 4) {
        dst[di] = clamp255(dv.getFloat32(si, true));
        dst[di + 1] = clamp255(dv.getFloat32(si + 4, true));
        dst[di + 2] = clamp255(dv.getFloat32(si + 8, true));
        dst[di + 3] = 255;
      }
      break;
    case ImageFormat.RGBA32323232F:
      for (let i = 0; i < w * h; i++, si += 16, di += 4) {
        dst[di] = clamp255(dv.getFloat32(si, true));
        dst[di + 1] = clamp255(dv.getFloat32(si + 4, true));
        dst[di + 2] = clamp255(dv.getFloat32(si + 8, true));
        dst[di + 3] = clamp255(dv.getFloat32(si + 12, true));
      }
      break;
    case ImageFormat.RGBA16161616: // 16-bit signed fixed point (mantissa)
      for (let i = 0; i < w * h; i++, si += 8, di += 4) {
        // 16-bit SNorm-ish: 0..255 mapping
        dst[di] = clamp255(dv.getInt16(si, true));
        dst[di + 1] = clamp255(dv.getInt16(si + 2, true));
        dst[di + 2] = clamp255(dv.getInt16(si + 4, true));
        dst[di + 3] = clamp255(dv.getInt16(si + 6, true));
      }
      break;
    default:
      throw new Error(`Unsupported raw image format: ${fmt}`);
  }
}

// Decode any supported format (compressed or raw) into RGBA.
export function decodeToRGBA(src: Uint8Array, w: number, h: number, fmt: number): Uint8Array {
  const dst = new Uint8Array(w * h * 4);
  switch (fmt) {
    case ImageFormat.DXT1:
      decompressDXT1(src, w, h, dst, false);
      break;
    case ImageFormat.DXT1_ONEBITALPHA:
      decompressDXT1(src, w, h, dst, true);
      break;
    case ImageFormat.DXT3:
      decompressDXT3(src, w, h, dst);
      break;
    case ImageFormat.DXT5:
      decompressDXT5(src, w, h, dst);
      break;
    default:
      decodeRaw(src, w, h, fmt, dst);
  }
  return dst;
}
