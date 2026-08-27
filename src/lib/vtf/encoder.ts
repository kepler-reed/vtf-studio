// DXT (BC1/BC2/BC3) block compressors — pure TS.
// Used for VTF export (compression). These are simple, deterministic box-fit
// compressors suitable for authoring tools; quality is good for flat/gradient
// surfaces and acceptable for photo content.

export function quantize565(r: number, g: number, b: number): number {
  return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
}
export function un565(v: number): [number, number, number] {
  const r = (v & 0xf800) >> 11, g = (v & 0x07e0) >> 5, b = v & 0x001f;
  return [r << 3 | r >> 2, g << 2 | g >> 4, b << 3 | b >> 2];
}

function pxAt(rgba: Uint8Array, w: number, h: number, x: number, y: number, stride = 4): [number, number, number, number] {
  x = Math.max(0, Math.min(w - 1, x));
  y = Math.max(0, Math.min(h - 1, y));
  const i = (y * w + x) * stride;
  return [rgba[i], rgba[i + 1], rgba[i + 2], stride === 4 ? rgba[i + 3] : 255];
}

function blockBBox(rgba: Uint8Array, w: number, h: number, bx0: number, by0: number): { min: [number, number, number]; max: [number, number, number]; alphaCount: number } {
  let rMin = 255, gMin = 255, bMin = 255, rMax = 0, gMax = 0, bMax = 0, alphaCount = 0;
  for (let yy = 0; yy < 4; yy++) {
    for (let xx = 0; xx < 4; xx++) {
      const x = Math.min(bx0 + xx, w - 1), y = Math.min(by0 + yy, h - 1);
      const i = (y * w + x) * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2], a = rgba[i + 3];
      if (a < 128) alphaCount++;
      if (r < rMin) rMin = r; if (r > rMax) rMax = r;
      if (g < gMin) gMin = g; if (g > gMax) gMax = g;
      if (b < bMin) bMin = b; if (b > bMax) bMax = b;
    }
  }
  return { min: [rMin, gMin, bMin], max: [rMax, gMax, bMax], alphaCount };
}

function pickEndpoints(min: [number, number, number], max: [number, number, number]): [number, number] {
  let c0 = quantize565(min[0], min[1], min[2]);
  let c1 = quantize565(max[0], max[1], max[2]);
  if (c0 <= c1) {
    const r0 = Math.max(min[0] - 2, 0), g0 = Math.max(min[1] - 2, 0), b0 = Math.max(min[2] - 2, 0);
    c0 = quantize565(r0, g0, b0);
  }
  return [c0, c1];
}

function colorDist(rgba: Uint8Array, i: number, p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number]): number {
  let best = 1e9, bi = 0;
  const colors = [p0, p1, p2, p3];
  const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
  for (let k = 0; k < 4; k++) {
    const dr = r - colors[k][0], dg = g - colors[k][1], db = b - colors[k][2];
    const d = dr * dr + dg * dg + db * db;
    if (d < best) { best = d; bi = k; }
  }
  return bi;
}

// ---- BC1 (DXT1) ----
export function compressBC1(rgba: Uint8Array, w: number, h: number, oneBitAlpha = false): Uint8Array {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4);
  const out = new Uint8Array(bw * bh * 8);
  let o = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const { min, max, alphaCount } = blockBBox(rgba, w, h, bx * 4, by * 4);
      const useTransparent = oneBitAlpha && alphaCount * 2 >= 16;
      let c0 = quantize565(min[0], min[1], min[2]);
      let c1 = quantize565(max[0], max[1], max[2]);
      if (useTransparent) {
        if (c0 > c1) { const t = c0; c0 = c1; c1 = t; }
      } else {
        if (c0 <= c1) { if (c0 === c1) c1 = quantize565(Math.min(max[0] + 4, 255), Math.min(max[1] + 4, 255), Math.min(max[2] + 4, 255)); else { const t = c0; c0 = c1; c1 = t; } }
      }
      const u0 = un565(c0), u1 = un565(c1);
      let c2: [number, number, number], c3: [number, number, number];
      if (useTransparent) {
        c2 = [(u0[0] + u1[0]) / 2, (u0[1] + u1[1]) / 2, (u0[2] + u1[2]) / 2];
        c3 = [0, 0, 0];
      } else {
        c2 = [(2 * u0[0] + u1[0]) / 3, (2 * u0[1] + u1[1]) / 3, (2 * u0[2] + u1[2]) / 3];
        c3 = [(u0[0] + 2 * u1[0]) / 3, (u0[1] + 2 * u1[1]) / 3, (u0[2] + 2 * u1[2]) / 3];
      }
      out[o] = c0 & 0xff; out[o + 1] = c0 >> 8;
      out[o + 2] = c1 & 0xff; out[o + 3] = c1 >> 8;
      let bits = 0;
      for (let yy = 0; yy < 4; yy++) {
        for (let xx = 0; xx < 4; xx++) {
          const x = Math.min(bx * 4 + xx, w - 1), y = Math.min(by * 4 + yy, h - 1);
          const i = (y * w + x) * 4;
          let idx: number;
          if (useTransparent && rgba[i + 3] < 128) idx = 3;
          else idx = colorDist(rgba, i, u0, u1, c2, c3);
          bits |= idx << (2 * (yy * 4 + xx));
        }
      }
      out[o + 4] = bits & 0xff; out[o + 5] = (bits >> 8) & 0xff;
      out[o + 6] = (bits >> 16) & 0xff; out[o + 7] = (bits >> 24) & 0xff;
      o += 8;
    }
  }
  return out;
}

// ---- BC3 (DXT5): alpha block + BC1 color ----
function compressAlphaBlock(rgba: Uint8Array, w: number, h: number, bx0: number, by0: number): Uint8Array {
  const alphas: number[] = [];
  for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) {
    const x = Math.min(bx0 + xx, w - 1), y = Math.min(by0 + yy, h - 1);
    alphas.push(rgba[(y * w + x) * 4 + 3]);
  }
  let a0 = 255, a1 = 0;
  for (const a of alphas) { if (a < a0) a0 = a; if (a > a1) a1 = a; }
  // use 8-interp mode when a0>a1
  const use8 = a0 > a1;
  let tbl: number[] = [a0, a1];
  if (use8) { for (let i = 1; i <= 6; i++) tbl.push(((6 - i) * a0 + i * a1) / 6 | 0); }
  else { for (let i = 1; i <= 4; i++) tbl.push(((4 - i) * a0 + i * a1) / 4 | 0); tbl.push(0, 255); }
  const out = new Uint8Array(8);
  out[0] = a0; out[1] = a1;
  let bitsLo = 0, bitsHi = 0;
  for (let i = 0; i < 16; i++) {
    const a = alphas[i];
    let best = 0, bd = 256;
    for (let k = 0; k < 8; k++) { const d = Math.abs(a - tbl[k]); if (d < bd) { bd = d; best = k; } }
    if (i < 8) bitsLo |= best << (3 * i);
    else bitsHi |= best << (3 * (i - 8));
  }
  out[2] = bitsLo & 0xff; out[3] = (bitsLo >> 8) & 0xff; out[4] = (bitsLo >> 16) & 0xff;
  out[5] = bitsHi & 0xff; out[6] = (bitsHi >> 8) & 0xff; out[7] = (bitsHi >> 16) & 0xff;
  return out;
}

export function compressBC3(rgba: Uint8Array, w: number, h: number): Uint8Array {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4);
  const out = new Uint8Array(bw * bh * 16);
  let o = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const alpha = compressAlphaBlock(rgba, w, h, bx * 4, by * 4);
      const { min, max } = blockBBox(rgba, w, h, bx * 4, by * 4);
      let c0 = quantize565(min[0], min[1], min[2]);
      let c1 = quantize565(max[0], max[1], max[2]);
      if (c0 <= c1) { const t = c0; c0 = c1; c1 = t; }
      const u0 = un565(c0), u1 = un565(c1);
      const c2: [number, number, number] = [(2 * u0[0] + u1[0]) / 3, (2 * u0[1] + u1[1]) / 3, (2 * u0[2] + u1[2]) / 3];
      const c3: [number, number, number] = [(u0[0] + 2 * u1[0]) / 3, (u0[1] + 2 * u1[1]) / 3, (u0[2] + 2 * u1[2]) / 3];
      out.set(alpha, o);
      out[o + 8] = c0 & 0xff; out[o + 9] = c0 >> 8;
      out[o + 10] = c1 & 0xff; out[o + 11] = c1 >> 8;
      let bits = 0;
      for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) {
        const x = Math.min(bx * 4 + xx, w - 1), y = Math.min(by * 4 + yy, h - 1);
        const i = (y * w + x) * 4;
        const idx = colorDist(rgba, i, u0, u1, c2, c3);
        bits |= idx << (2 * (yy * 4 + xx));
      }
      out[o + 12] = bits & 0xff; out[o + 13] = (bits >> 8) & 0xff;
      out[o + 14] = (bits >> 16) & 0xff; out[o + 15] = (bits >> 24) & 0xff;
      o += 16;
    }
  }
  return out;
}

// ---- Mip chain generation (2x2 area filter) ----
export function genMipFromRGBA(rgba: Uint8Array, w: number, h: number): { data: Uint8Array; w: number; h: number } {
  const nw = Math.max(w >> 1, 1), nh = Math.max(h >> 1, 1);
  const out = new Uint8Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const sx = Math.min(x * 2 + dx, w - 1), sy = Math.min(y * 2 + dy, h - 1);
          const i = (sy * w + sx) * 4;
          r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; a += rgba[i + 3]; n++;
        }
      }
      const o = (y * nw + x) * 4;
      out[o] = r / n | 0; out[o + 1] = g / n | 0; out[o + 2] = b / n | 0; out[o + 3] = a / n | 0;
    }
  }
  return { data: out, w: nw, h: nh };
}

export function genMipChain(rgba: Uint8Array, w: number, h: number, count?: number): { data: Uint8Array; w: number; h: number }[] {
  const chain: { data: Uint8Array; w: number; h: number }[] = [];
  let cur = rgba, cw = w, ch = h;
  const maxMips = count ?? (Math.floor(Math.log2(Math.max(w, h))) + 1);
  for (let m = 0; m < maxMips; m++) {
    chain.push({ data: cur, w: cw, h: ch });
    if (cw === 1 && ch === 1) break;
    const next = genMipFromRGBA(cur, cw, ch);
    cur = next.data; cw = next.w; ch = next.h;
  }
  return chain;
}
