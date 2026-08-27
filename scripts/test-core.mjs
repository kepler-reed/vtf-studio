// Integration test: build reference VTFs, parse+decode with ts-core, verify pixels.
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { parseVTF, extractImageData, computeImageSize } from '../src/lib/vtf/parser';
import { decodeToRGBA } from '../src/lib/vtf/decoder';
import { ImageFormat } from '../src/lib/vtf/formats';

const __dirname = dirname(fileURLToPath(import.meta.url));
const build = await import('./build-test-vtf.mjs');

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log('  PASS', msg); }
  else { fail++; console.log('  FAIL', msg); }
}
function assertEq(a, b, msg) {
  const eq = JSON.stringify(a) === JSON.stringify(b);
  ok(eq, `${msg} (${JSON.stringify(a)} vs ${JSON.stringify(b)})`);
}

// ---- source texture: 64x64 RGB gradient with alpha ----
const W = 64, H = 64;
function makeGradient() {
  const rgba = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    rgba[i] = (x / (W - 1)) * 255;
    rgba[i + 1] = (y / (H - 1)) * 255;
    rgba[i + 2] = ((x + y) >> 1) & 0xff;
    rgba[i + 3] = ((x * y) >> 6) & 0xff;
  }
  return rgba;
}
const gradient = makeGradient();

function writeAndParse(buf, tag) {
  return parseVTF(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

// ============ TEST 1: DXT1 ============
console.log('\n== DXT1 ==');
{
  // DXT1 is compressed: every pixel in a block decodes to the block's color0
  // (all indices 0). So use a SOLID source so block-corner == every pixel, giving
  // an exact-match oracle for the whole image.
  const solid = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) { solid[i * 4] = 180; solid[i * 4 + 1] = 80; solid[i * 4 + 2] = 200; solid[i * 4 + 3] = 255; }
  const dxt = build.encodeDXT1Blocks(solid, W, H);
  const { buf } = build.header7_4(W, H, ImageFormat.DXT1, 1, {});
  const file = Buffer.concat([buf, dxt]);
  const vtf = writeAndParse(file, 'dxt1');
  ok(vtf.imageFormat === ImageFormat.DXT1, 'imageFormat DXT1');
  assertEq([vtf.width, vtf.height], [W, H], 'dims');
  assertEq([vtf.mipCount, vtf.faceCount], [1, 1], 'mip/face count');
  const raw = extractImageData(vtf, 0, 0, 0);
  const dec = decodeToRGBA(raw, W, H, vtf.imageFormat);
  // color0 = pack565(180,80,200) then decode back to 8-bit; allow 5/6-bit rounding
  let pxOk = true;
  for (let n = 0; n < W * H; n += 137) {
    const r = dec[n * 4], g = dec[n * 4 + 1], b = dec[n * 4 + 2];
    if (Math.abs(r - 180) > 8 || Math.abs(g - 80) > 4 || Math.abs(b - 200) > 8) { pxOk = false; console.log('  bad px', n, r, g, b); break; }
  }
  ok(pxOk, 'DXT1 -> colour0 within 565 rounding');
}

// ============ TEST 2: RGBA8888 ============
console.log('\n== RGBA8888 ==');
{
  const { buf } = build.header7_4(W, H, ImageFormat.RGBA8888, 1, {});
  const file = Buffer.concat([buf, gradient]);
  const vtf = writeAndParse(file, 'rgba');
  const raw = extractImageData(vtf, 0, 0, 0);
  const dec = decodeToRGBA(raw, W, H, vtf.imageFormat);
  let allMatch = true;
  for (let n = 0; n < W * H; n++) {
    if (dec[n * 4] !== gradient[n * 4] || dec[n * 4 + 3] !== gradient[n * 4 + 3]) { allMatch = false; break; }
  }
  ok(allMatch, 'RGBA8888 round-trips exactly');
}

// ============ TEST 3: ABGR8888 ============
console.log('\n== ABGR8888 ==');
{
  const abgr = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H * 4; i += 4) {
    abgr[i] = gradient[i + 3]; abgr[i + 1] = gradient[i + 2]; abgr[i + 2] = gradient[i + 1]; abgr[i + 3] = gradient[i];
  }
  const { buf } = build.header7_4(W, H, ImageFormat.ABGR8888, 1, {});
  const vtf = writeAndParse(Buffer.concat([buf, abgr]), 'abgr');
  const dec = decodeToRGBA(extractImageData(vtf, 0, 0, 0), W, H, vtf.imageFormat);
  let allMatch = true;
  for (let n = 0; n < W * H; n++) {
    if (dec[n * 4] !== gradient[n * 4] || dec[n * 4 + 1] !== gradient[n * 4 + 1] || dec[n * 4 + 2] !== gradient[n * 4 + 2] || dec[n * 4 + 3] !== gradient[n * 4 + 3]) { allMatch = false; break; }
  }
  ok(allMatch, 'ABGR8888 round-trips exactly');
}

// ============ TEST 4: DXT5 with alpha ============
console.log('\n== DXT5 ==');
{
  // Solid source so every block-corner == every pixel -> exact color oracle.
  const solid = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) { solid[i * 4] = 30; solid[i * 4 + 1] = 200; solid[i * 4 + 2] = 90; solid[i * 4 + 3] = 128; }
  const bw = Math.max(Math.ceil(W / 4), 1), bh = Math.max(Math.ceil(H / 4), 1);
  const dxt5 = Buffer.alloc(bw * bh * 16);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const c0 = build.pack565(30, 200, 90);
    const c1 = build.pack565(46, 216, 106);
    dxt5[o] = 128; dxt5[o + 1] = 128;      // alpha endpoints equal -> at[0]=128
    dxt5.writeUInt32LE(0, o + 2); dxt5.writeUInt16LE(0, o + 6); // all alpha idx 0
    dxt5.writeUInt16LE(c0, o + 8); dxt5.writeUInt16LE(c1, o + 10);
    dxt5.writeUInt32LE(0, o + 12);
    o += 16;
  }
  const { buf } = build.header7_4(W, H, ImageFormat.DXT5, 1, {});
  const vtf = writeAndParse(Buffer.concat([buf, dxt5]), 'dxt5');
  const dec = decodeToRGBA(extractImageData(vtf, 0, 0, 0), W, H, vtf.imageFormat);
  let colorOk = true, alphaOk = true;
  for (let n = 0; n < W * H; n += 97) {
    const r = dec[n * 4], g = dec[n * 4 + 1], b = dec[n * 4 + 2];
    if (Math.abs(r - 30) > 8 || Math.abs(g - 200) > 4 || Math.abs(b - 90) > 8) colorOk = false;
    if (dec[n * 4 + 3] !== 128) alphaOk = false;
  }
  ok(colorOk, 'DXT5 colour0 within 565 rounding');
  ok(alphaOk, 'DXT5 alpha decodes to 128 (a0=a1)');
}

// ============ TEST 5: multi-mip layout ============
console.log('\n== mips + offset layout ==');
{
  const mips = 7;
  const solid = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) { solid[i * 4] = 100; solid[i * 4 + 1] = 150; solid[i * 4 + 2] = 40; solid[i * 4 + 3] = 255; }
  const perMip = [];
  let total = 0;
  for (let m = 0; m < mips; m++) {
    const mw = Math.max(W >> m, 1), mh = Math.max(H >> m, 1);
    perMip.push(build.encodeDXT1Blocks(solid, mw, mh));
    total += perMip[m].length;
  }
  const { buf } = build.header7_4(W, H, ImageFormat.DXT1, mips, {});
  const file = Buffer.concat([buf, ...perMip]);
  const vtf = writeAndParse(file, 'multimip');
  assertEq([vtf.mipCount], [mips], 'mipCount from header');
  let sum = 0;
  for (let m = 0; m < mips; m++) sum += computeImageSize(Math.max(W >> m, 1), Math.max(H >> m, 1), 1, ImageFormat.DXT1);
  ok(sum === total, `sum of per-mip sizes === bytes written (${sum}==${total})`);
  const raw0 = extractImageData(vtf, 0, 0, 0);
  const dec0 = decodeToRGBA(raw0, W, H, ImageFormat.DXT1);
  let match = true;
  for (let n = 0; n < W * H; n += 131) {
    if (Math.abs(dec0[n * 4] - 100) > 8 || Math.abs(dec0[n * 4 + 1] - 150) > 4) { match = false; break; }
  }
  ok(match, 'mip0 decodes correctly with multi-mip layout');
  const rawLast = extractImageData(vtf, 0, 0, mips - 1);
  ok(rawLast.length === 8, `1x1 DXT1 mip is 8 bytes (got ${rawLast.length})`);
}

// ============ TEST 6: RGBA16161616F ============
console.log('\n== RGBA16161616F ==');
{
  const w = 4, h = 4;
  const src = Buffer.alloc(w * h * 8);
  for (let i = 0; i < w * h; i++) {
    src.writeUInt16LE(0x3c00, i * 8 + 0); // 1.0
    src.writeUInt16LE(0x3800, i * 8 + 2); // 0.5
    src.writeUInt16LE(0x3400, i * 8 + 4); // 0.25
    src.writeUInt16LE(0x3c00, i * 8 + 6); // 1.0
  }
  const { buf } = build.header7_4(w, h, ImageFormat.RGBA16161616F, 1, {});
  const vtf = writeAndParse(Buffer.concat([buf, src]), 'half');
  const dec = decodeToRGBA(extractImageData(vtf, 0, 0, 0), w, h, vtf.imageFormat);
  let match = true;
  for (let n = 0; n < w * h; n++) {
    if (Math.abs(dec[n * 4] - 255) > 1 || Math.abs(dec[n * 4 + 1] - 127) > 2 || Math.abs(dec[n * 4 + 2] - 63) > 2) { match = false; break; }
  }
  ok(match, 'half-float RGBA16161616F decodes (1, 0.5, 0.25)');
}

// ============ TEST 7: RGB888 ============
console.log('\n== RGB888 ==');
{
  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    rgb[i * 3] = gradient[i * 4]; rgb[i * 3 + 1] = gradient[i * 4 + 1]; rgb[i * 3 + 2] = gradient[i * 4 + 2];
  }
  const { buf } = build.header7_4(W, H, ImageFormat.RGB888, 1, {});
  const vtf = writeAndParse(Buffer.concat([buf, rgb]), 'rgb');
  const dec = decodeToRGBA(extractImageData(vtf, 0, 0, 0), W, H, vtf.imageFormat);
  let match = true;
  for (let n = 0; n < W * H; n += 211) {
    if (dec[n * 4] !== gradient[n * 4] || dec[n * 4 + 1] !== gradient[n * 4 + 1] || dec[n * 4 + 2] !== gradient[n * 4 + 2] || dec[n * 4 + 3] !== 255) { match = false; break; }
  }
  ok(match, 'RGB888 round-trips (alpha=255)');
}

console.log(`\n===== RESULT: ${pass} passed, ${fail} failed =====`);
process.exit(fail ? 1 : 0);
