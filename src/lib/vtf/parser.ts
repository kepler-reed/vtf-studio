import { getImageFormatInfo, imageFormatName, ImageFormat } from './formats';

// Texturing flags — ported from VTFFormat.h
export const TEXTUREFLAGS = {
  POINTSAMPLE: 0x00000001,
  TRILINEAR: 0x00000002,
  CLAMPS: 0x00000004,
  CLAMPT: 0x00000008,
  ANISOTROPIC: 0x00000010,
  HINT_DXT5: 0x00000020,
  SRGB: 0x00000040,
  NORMAL: 0x00000080,
  NOMIP: 0x00000100,
  NOLOD: 0x00000200,
  MINMIP: 0x00000400,
  PROCEDURAL: 0x00000800,
  ONEBITALPHA: 0x00001000,
  EIGHTBITALPHA: 0x00002000,
  ENVMAP: 0x00004000,
  RENDERTARGET: 0x00008000,
  DEPTHRENDERTARGET: 0x00010000,
  NODEBUGOVERRIDE: 0x00020000,
  SINGLECOPY: 0x00040000,
  CLAMPU: 0x02000000,
  VERTEXTEXTURE: 0x04000000,
  SSBUMP: 0x08000000,
  BORDER: 0x20000000,
} as const;

export const RESOURCE_CRC = 0x43435203; // 'CRC' | 0x02
export const RESOURCE_LOD = 0x4c4f4403; // 'LOD' | 0x02
export const RESOURCE_TSO = 0x54534f03; // 'TSO' | 0x02
export const RESOURCE_KVD = 0x4b5644; // 'KVD'
export const RESOURCE_SHEET = 0x1000; // 0x10 << 8
export const RESOURCE_LOWRES = 0x0100; // 0x01 << 8

// Layout: only cubemap (environment) textures have 6 faces (envmap + inverted legacy).
function faceCountForFlags(flags: number): number {
  return flags & TEXTUREFLAGS.ENVMAP ? 6 : 1;
}

// ComputeDataOffset — ported 1:1 from CVTFFile::ComputeDataOffset
function computeDataOffset(
  width: number, height: number, depth: number,
  frame: number, face: number, mip: number,
  fmt: number, mipCount: number, frameCount: number, faceCount: number, sliceCount = 1,
): number {
  let offset = 0;
  // transpose past all frames+faces of the higher mips
  for (let i = mipCount - 1; i > mip; i--) {
    offset += mipSize(width, height, depth, i, fmt) * frameCount * faceCount;
  }
  const uiTemp1 = mipSize(width, height, depth, mip, fmt);
  const uiTemp2 = mipSize(width, height, 1, mip, fmt);
  offset += uiTemp1 * frame * faceCount * sliceCount;
  offset += uiTemp1 * face * sliceCount;
  offset += uiTemp2 * 0; // slice 0 for single-depth
  return offset;
}

function mipWidth(uiW: number, mip: number): number {
  let w = uiW >> mip;
  if (w < 1) w = 1;
  return w;
}
function mipHeight(uiH: number, mip: number): number {
  let h = uiH >> mip;
  if (h < 1) h = 1;
  return h;
}

// ComputeMipmapSize — ported from CVTFFile::ComputeMipmapSize
export function mipSize(width: number, height: number, depth: number, mip: number, fmt: number): number {
  return computeImageSize(mipWidth(width, mip), mipHeight(height, mip), depth >> mip < 1 ? 1 : depth >> mip, fmt);
}

// ComputeImageSize(single) — ported from CVTFFile::ComputeImageSize
export function computeImageSize(uiWidth: number, uiHeight: number, uiDepth: number, fmt: number): number {
  switch (fmt) {
    case ImageFormat.DXT1:
    case ImageFormat.DXT1_ONEBITALPHA:
      if (uiWidth < 4 && uiWidth > 0) uiWidth = 4;
      if (uiHeight < 4 && uiHeight > 0) uiHeight = 4;
      return Math.floor((uiWidth + 3) / 4) * Math.floor((uiHeight + 3) / 4) * 8 * uiDepth;
    case ImageFormat.DXT3:
    case ImageFormat.DXT5:
    case ImageFormat.ATI2N:
      if (uiWidth < 4 && uiWidth > 0) uiWidth = 4;
      if (uiHeight < 4 && uiHeight > 0) uiHeight = 4;
      return Math.floor((uiWidth + 3) / 4) * Math.floor((uiHeight + 3) / 4) * 16 * uiDepth;
    case ImageFormat.ATI1N:
      if (uiWidth < 4 && uiWidth > 0) uiWidth = 4;
      if (uiHeight < 4 && uiHeight > 0) uiHeight = 4;
      return Math.floor((uiWidth + 3) / 4) * Math.floor((uiHeight + 3) / 4) * 8 * uiDepth;
    default:
      return uiWidth * uiHeight * uiDepth * getImageFormatInfo(fmt).bytesPerPixel;
  }
}

export interface VTFResourceEntry {
  type: number;
  flags: number;
  data: number; // offset (or inline value for no-data-chunk resources)
  name: string;
}

export interface VTFResourceData {
  size: number;
  offset: number; // absolute offset in file
}

export interface VTF {
  versionMajor: number;
  versionMinor: number;
  headerSize: number;
  width: number;
  height: number;
  depth: number;
  flags: number;
  frames: number;
  startFrame: number;
  reflectivity: [number, number, number];
  bumpScale: number;
  imageFormat: number;
  imageFormatName: string;
  mipCount: number;
  lowResImageFormat: number;
  lowResImageWidth: number;
  lowResImageHeight: number;
  resources: {
    entries: VTFResourceEntry[];
    byName: Record<string, VTFResourceEntry>;
    data: Record<number, VTFResourceData>;
  };
  // derived
  faceCount: number;
  hasDepth: boolean;
  fileSize: number;
  // absolute file offset where the image data block starts
  imageDataBlockOffset: number;
  data: ArrayBuffer;

  lowResThumb: Uint8Array | null; // decoded RGBA low-res thumbnail

  // resource payloads (decoded)
  kvData: ArrayBuffer | null;
  crc: number | null;
  lodClampU: number | null;
  lodClampV: number | null;
  tsoFlags: number | null;
}

const FLAG_NAMES: [number, string][] = [
  [TEXTUREFLAGS.POINTSAMPLE, 'POINTSAMPLE'],
  [TEXTUREFLAGS.TRILINEAR, 'TRILINEAR'],
  [TEXTUREFLAGS.CLAMPS, 'CLAMPS'],
  [TEXTUREFLAGS.CLAMPT, 'CLAMPT'],
  [TEXTUREFLAGS.ANISOTROPIC, 'ANISOTROPIC'],
  [TEXTUREFLAGS.HINT_DXT5, 'HINT_DXT5'],
  [TEXTUREFLAGS.SRGB, 'SRGB'],
  [TEXTUREFLAGS.NORMAL, 'NORMAL'],
  [TEXTUREFLAGS.NOMIP, 'NOMIP'],
  [TEXTUREFLAGS.NOLOD, 'NOLOD'],
  [TEXTUREFLAGS.MINMIP, 'MINMIP'],
  [TEXTUREFLAGS.PROCEDURAL, 'PROCEDURAL'],
  [TEXTUREFLAGS.ONEBITALPHA, 'ONEBITALPHA'],
  [TEXTUREFLAGS.EIGHTBITALPHA, 'EIGHTBITALPHA'],
  [TEXTUREFLAGS.ENVMAP, 'ENVMAP'],
  [TEXTUREFLAGS.RENDERTARGET, 'RENDERTARGET'],
  [TEXTUREFLAGS.DEPTHRENDERTARGET, 'DEPTHRENDERTARGET'],
  [TEXTUREFLAGS.NODEBUGOVERRIDE, 'NODEBUGOVERRIDE'],
  [TEXTUREFLAGS.SINGLECOPY, 'SINGLECOPY'],
  [TEXTUREFLAGS.CLAMPU, 'CLAMPU'],
  [TEXTUREFLAGS.VERTEXTEXTURE, 'VERTEXTEXTURE'],
  [TEXTUREFLAGS.SSBUMP, 'SSBUMP'],
  [TEXTUREFLAGS.BORDER, 'BORDER'],
];

export function describeFlags(flags: number): string[] {
  const out: string[] = [];
  let rem = flags >>> 0;
  for (const [bit, name] of FLAG_NAMES) {
    if (rem & bit) out.push(name);
  }
  return out;
}

function resourceName(type: number): string {
  // three ASCII chars of the low 24 bits
  const c1 = String.fromCharCode(type & 0xff);
  const c2 = String.fromCharCode((type >> 8) & 0xff);
  const c3 = String.fromCharCode((type >> 16) & 0xff);
  const full = c1 + c2 + c3;
  if (type === RESOURCE_CRC) return 'CRC';
  if (type === RESOURCE_LOD) return 'LOD (Texture LOD Control)';
  if (type === RESOURCE_TSO) return 'TSO (Texture Settings Ex)';
  if (type === RESOURCE_KVD) return 'KVD (Key-Value Data)';
  if (type === RESOURCE_SHEET) return 'Sheet';
  if (type === RESOURCE_LOWRES) return 'Low-Res Image';
  if (/^[ -~]{3}$/.test(full)) return full;
  return `0x${type.toString(16).padStart(6, '0')}`;
}

export function parseVTF(buffer: ArrayBuffer): VTF {
  const ctx: { crc: number | null; lodClampU: number | null; lodClampV: number | null; tsoFlags: number | null; lowResRaw: { raw: ArrayBuffer; fmt: number; w: number; h: number } | null } = {
    crc: null, lodClampU: null, lodClampV: null, tsoFlags: null, lowResRaw: null,
  };
  const view = new DataView(buffer);
  const u8 = new Uint8Array(buffer);
  const fileSize = buffer.byteLength;
  if (fileSize < 16) throw new Error('File too small to be a VTF');

  const magic = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
  if (magic !== 'VTF\0') throw new Error(`Not a VTF file (magic "${magic}")`);

  const versionMajor = view.getUint32(4, true);
  const versionMinor = view.getUint32(8, true);
  let headerSize = view.getUint32(12, true);
  const version = versionMajor + versionMinor / 10;

  // In VTFLib, headerSize is clamped to struct size; but many real files report it.
  // Minimum header size is 16 (base file header).
  if (headerSize < 16) headerSize = 16;

  let o = 16;
  const width = view.getUint16(o, true); o += 2;
  const height = view.getUint16(o, true); o += 2;
  const flags = view.getUint32(o, true); o += 4;
  const frames = view.getUint16(o, true); o += 2;
  const startFrame = view.getUint16(o, true); o += 2;
  o += 4; // padding0 4 bytes
  const reflectivity: [number, number, number] = [
    view.getFloat32(o, true), view.getFloat32(o + 4, true), view.getFloat32(o + 8, true),
  ];
  o += 12;
  o += 4; // padding1
  const bumpScale = view.getFloat32(o, true); o += 4;
  const imageFormat = view.getUint32(o, true); o += 4;
  const mipCount = u8[o]; o += 1;
  const lowResImageFormat = view.getUint32(o, true); o += 4;
  const lowResImageWidth = u8[o]; o += 1;
  const lowResImageHeight = u8[o]; o += 1;

  // depth only for 7.2+
  let depth = 1;
  if (version >= 7.2) {
    depth = view.getUint16(o, true);
    o += 2;
  }

  // raw image data block starts right after the resource dictionary
  let resourceCount = 0;
  let resourceDictOffset = o;

  if (version >= 7.3) {
    // 7.3+ header: Padding2[3] then ResourceCount (both 7.3 and 7.4 share this layout)
    o += 3;
    resourceCount = view.getUint32(o, true);
    o += 4;
  }

  const resourceDictEntries = new Array<number>(32).fill(0);
  let firstRealImageData = o + resourceCount * 8;

  // Read the resource dictionary entries (offsets stored in dict are absolute file offsets)
  const entries: VTFResourceEntry[] = [];
  const dataMap: Record<number, VTFResourceData> = {};
  const byName: Record<string, VTFResourceEntry> = {};

  // The headerSize reported may be larger than the minimum; resources live right after.
  // We rely on resourceCount * 8 for the dict size. But some writers pad the header.
  // Safe approach: if the reported headerSize is bigger than our computed end, align to it.

  // read dict
  for (let i = 0; i < resourceCount; i++) {
    const type = view.getUint32(o, true);
    const data = view.getUint32(o + 4, true);
    o += 8;
    const flagsByte = (type >> 24) & 0xff;
    const hasNoDataChunk = (flagsByte & 0x02) !== 0;
    const entry: VTFResourceEntry = {
      type: type & 0x00ffffff,
      flags: flagsByte,
      data,
      name: resourceName(type & 0x00ffffff),
    };
    entries.push(entry);
    byName[entry.name.split(' ')[0].toUpperCase()] = entry;
    if (hasNoDataChunk) {
      // data field is an inline value
      if (entry.type === RESOURCE_CRC) ctx.crc = data;
      if (entry.type === RESOURCE_LOD) {
        ctx.lodClampU = data & 0xff;
        ctx.lodClampV = (data >> 8) & 0xff;
      }
      if (entry.type === RESOURCE_TSO) ctx.tsoFlags = data;
    } else {
      dataMap[entry.type] = { size: 0, offset: data }; // size resolved later
    }
  }

  // Compute the end of the resource dictionary region.
  const dictEnd = resourceDictOffset + resourceCount * 8;
  let imageDataBlockOffset = dictEnd;

  if (version >= 7.4) {
    // 7.4+ may pad the header to 16 bytes
    // align to 16
    imageDataBlockOffset = Math.ceil(dictEnd / 16) * 16;
  }

  // The reported headerSize, if larger, should be where image data begins.
  // But resource dict offsets are absolute; for safety use max(our computed, headerState).
  // Real VTF tools write headerSize that includes the dict; the raw image block is right after.
  imageDataBlockOffset = Math.max(imageDataBlockOffset, headerSize);

  const faceCount = faceCountForFlags(flags);
  const hasDepth = version >= 7.2 && depth > 1;

  // ---- resources data (offsets are absolute from file start) ----
  for (const typeStr in dataMap) {
    const type = parseInt(typeStr, 10);
    const rr = dataMap[type];
    // Compute size = start of image data block - resource offset (usually the resource sits right before image data)
    // The KVD / sheet resources store their data immediately before the image block.
    if (type === RESOURCE_KVD || type === RESOURCE_SHEET) {
      rr.size = imageDataBlockOffset - rr.offset;
    }
  }

  // Low-res thumbnail: legacy VTF_LEGACY_RSRC_LOW_RES_IMAGE (0x0100), OR explicit resource.
  let lowResThumb: Uint8Array | null = null;
  const lowResEntry = entries.find((e) => e.type === RESOURCE_LOWRES);
  if (lowResEntry) {
    // decode after we have decoders — lazy; store raw
    lowResThumb = null;
    if (lowResImageFormat !== ImageFormat.NONE && lowResImageWidth > 0 && lowResImageHeight > 0 && lowResEntry.data) {
      const sz = computeImageSize(lowResImageWidth, lowResImageHeight, 1, lowResImageFormat);
      const raw = buffer.slice(lowResEntry.data, lowResEntry.data + sz);
      ctx.lowResRaw = { raw, fmt: lowResImageFormat, w: lowResImageWidth, h: lowResImageHeight };
    }
  } else if (version < 7.2) {
    // pre-7.2: thumbnail stored after header
    // (rare; skip detailed handling — handled by decoder if present in legacy block)
  }

  const kvData = byName['KVD'] && dataMap[RESOURCE_KVD] ? buffer.slice(dataMap[RESOURCE_KVD].offset, imageDataBlockOffset) : null;

  const vtf: VTF = {
    versionMajor,
    versionMinor,
    headerSize,
    width,
    height,
    depth,
    flags,
    frames,
    startFrame,
    reflectivity,
    bumpScale,
    imageFormat,
    imageFormatName: imageFormatName(imageFormat),
    mipCount: Math.max(mipCount, 1),
    lowResImageFormat,
    lowResImageWidth,
    lowResImageHeight,
    resources: { entries, byName, data: dataMap },
    faceCount,
    hasDepth,
    fileSize,
    imageDataBlockOffset,
    data: buffer,
    lowResThumb,
    kvData: kvData as ArrayBuffer | null,
    crc: ctx.crc,
    lodClampU: ctx.lodClampU,
    lodClampV: ctx.lodClampV,
    tsoFlags: ctx.tsoFlags,
  };
  return vtf;
}

// Extract a single image (frame, face, mip) raw bytes
export function extractImageData(vtf: VTF, frame: number, face: number, mip: number): Uint8Array {
  const fmt = vtf.imageFormat;
  const faceCount = vtf.faceCount;
  const frameCount = Math.max(vtf.frames, 1);
  const dw = mipWidth(vtf.width, mip);
  const dh = mipHeight(vtf.height, mip);
  const dd = vtf.hasDepth ? Math.max(vtf.depth >> mip, 1) : 1;
  const size = computeImageSize(dw, dh, dd, fmt);
  const offset = vtf.imageDataBlockOffset + computeDataOffset(
    vtf.width, vtf.height, vtf.depth,
    frame, face, mip,
    fmt, vtf.mipCount, frameCount, faceCount, dd,
  );
  // adjust slice handling: computeDataOffset above used slice 0. For depth>1 the caller
  // passes slice via face? We handle depth as a separate index below.
  return new Uint8Array(vtf.data, offset, size);
}

export function getMipDimensions(vtf: VTF, mip: number): { w: number; h: number; d: number } {
  return {
    w: mipWidth(vtf.width, mip),
    h: mipHeight(vtf.height, mip),
    d: vtf.hasDepth ? Math.max(vtf.depth >> mip, 1) : 1,
  };
}

// helper used by decoder UI
export function listMips(vtf: VTF): { mip: number; w: number; h: number }[] {
  const out: { mip: number; w: number; h: number }[] = [];
  for (let m = 0; m < vtf.mipCount; m++) {
    const dim = getMipDimensions(vtf, m);
    out.push({ mip: m, w: dim.w, h: dim.h });
  }
  return out;
}
