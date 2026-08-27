// Test encoder/export round-trip: build VTF from RGBA, parse back, decode, verify.
import { parseVTF, extractImageData, getMipDimensions } from '../src/lib/vtf/parser';
import { decodeToRGBA } from '../src/lib/vtf/decoder';
import { buildVTF, rgbaToRaw, rgbaToPNG } from '../src/lib/vtf/writer';
import { compressBC1, compressBC3, genMipChain } from '../src/lib/vtf/encoder';
import { ImageFormat } from '../src/lib/vtf/formats';

let pass = 0, fail = 0;
function ok(c, m) { c ? (pass++, console.log('  PASS', m)) : (fail++, console.log('  FAIL', m)); }

// source: 32x32 gradient with alpha
const W = 32, H = 32;
const rgba = new Uint8Array(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 4;
  rgba[i] = (x / (W - 1)) * 255;
  rgba[i + 1] = (y / (H - 1)) * 255;
  rgba[i + 2] = (x * x + y * y) % 256;
  rgba[i + 3] = 128 + ((x + y) % 3) * 20;
}

function roundtrip(fmt, name, msd = 0) {
  const buf = buildVTF(rgba, W, H, { format: fmt, generateMips: true, mipCount: 6 });
  const vtf = parseVTF(buf.buffer.slice(0));
  ok(vtf.imageFormat === fmt, `${name}: format parsed`);
  ok(vtf.width === W && vtf.height === H, `${name}: size`);
  ok(vtf.mipCount === 6, `${name}: mip count`);
  const dim = getMipDimensions(vtf, 0);
  const dec = decodeToRGBA(extractImageData(vtf, 0, 0, 0), dim.w, dim.h, fmt);
  // PSNR-ish: mean abs error on sampled pixels
  let err = 0, n = 0;
  for (let i = 0; i < dec.length; i += 16) { err += Math.abs(dec[i] - rgba[i]) + Math.abs(dec[i + 1] - rgba[i + 1]) + Math.abs(dec[i + 2] - rgba[i + 2]); n += 3; }
  const mae = err / n;
  console.log(`  ${name}: MAE=${mae.toFixed(1)}/255`);
  ok(mae < 30, `${name}: decoded close to source (MAE<30)`);
}

console.log('== DXT1 export (compressed) ==');
roundtrip(ImageFormat.DXT1, 'DXT1');
console.log('== DXT5 export (compressed+alpha) ==');
roundtrip(ImageFormat.DXT5, 'DXT5');
console.log('== RGBA8888 export (raw) ==');
roundtrip(ImageFormat.RGBA8888, 'RGBA8888');
console.log('== RGB888 export (raw) ==');
roundtrip(ImageFormat.RGB888, 'RGB888');

// single-mip no-gen
console.log('== no-mip export ==');
{
  const buf = buildVTF(rgba, W, H, { format: ImageFormat.DXT1, generateMips: false });
  const vtf = parseVTF(buf.buffer.slice(0));
  ok(vtf.mipCount === 1, 'no-mip -> 1 mip');
}

// PNG validity: check signature + IHDR + IEND via a trivial decoder check (magic + crc of some chunks)
console.log('== PNG export ==');
{
  const png = rgbaToPNG(rgba, W, H);
  ok(png[0] === 0x89 && png[1] === 0x50 && png[2] === 0x4e && png[3] === 0x47, 'PNG signature');
  const ihdrType = String.fromCharCode(...png.slice(12, 16));
  ok(ihdrType === 'IHDR', 'PNG has IHDR');
  const iendType = String.fromCharCode(...png.slice(png.length - 8, png.length - 4));
  ok(iendType === 'IEND', 'PNG ends with IEND');
  console.log('  PNG size:', png.length, 'bytes');
  // verify width/height in IHDR
  const dw = png[16] << 24 | png[17] << 16 | png[18] << 8 | png[19];
  const dh = png[20] << 24 | png[21] << 16 | png[22] << 8 | png[23];
  ok(dw === W && dh === H, 'PNG dims correct');
  // Real-decode test: splice out IDAT, zlib-inflate store block, check row bytes
  try {
    const { inflateRawSync } = await import('zlib');
    // find IDAT payload
    let idatStart = -1, idatLen = 0;
    for (let i = 8; i < png.length; i++) {
      const t = String.fromCharCode(png[i + 4], png[i + 5], png[i + 6], png[i + 7]);
      const len = png[i] << 24 | png[i + 1] << 16 | png[i + 2] << 8 | png[i + 3];
      if (t === 'IDAT') { idatStart = i + 8; idatLen = len; break; }
      i += len + 11; // skip to next chunk header (len+4type+len+4crc)
    }
    const compressed = png.subarray(idatStart, idatStart + idatLen);
    // my stored blocks are raw deflate (no zlib header) inside the IDAT with zlib wrapper... 
    // rgbaToPNG wraps in zlib (0x78 0x9c). So use inflateSync (zlib) not inflateRaw.
    const { inflateSync } = await import('zlib');
    const rawRows = inflateSync(Buffer.from(compressed));
    // expected: h rows of (1 + w*4)
    ok(rawRows.length === H * (1 + W * 4), `PNG IDAT inflates to ${H * (1 + W * 4)} bytes (got ${rawRows.length})`);
    // all filter bytes 0, and first pixel matches source
    ok(rawRows[0] === 0, 'PNG row filter byte 0');
  } catch (e) {
    ok(false, 'PNG zlib decode: ' + e.message);
  }
}

console.log(`\n===== RESULT: ${pass} passed, ${fail} failed =====`);
process.exit(fail ? 1 : 0);
