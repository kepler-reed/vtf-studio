// Image format directory — ported 1:1 from VTFLib VTFFile.cpp VTFImageFormatInfo[]
// Entry: [name, bitsPerPixel, bytesPerPixel, rBits, gBits, bBits, aBits, isCompressed, isSupported]

export const IMAGE_FORMAT_NONE = -1;
export enum ImageFormat {
  RGBA8888 = 0,
  ABGR8888,
  RGB888,
  BGR888,
  RGB565,
  I8,
  IA88,
  P8,
  A8,
  RGB888_BLUESCREEN,
  BGR888_BLUESCREEN,
  ARGB8888,
  BGRA8888,
  DXT1,
  DXT3,
  DXT5,
  BGRX8888,
  BGR565,
  BGRX5551,
  BGRA4444,
  DXT1_ONEBITALPHA,
  BGRA5551,
  UV88,
  UVWQ8888,
  RGBA16161616F,
  RGBA16161616,
  UVLX8888,
  R32F,
  RGB323232F,
  RGBA32323232F,
  NV_DST16,
  NV_DST24,
  NV_INTZ,
  NV_RAWZ,
  ATI_DST16,
  ATI_DST24,
  NV_NULL,
  ATI1N,
  ATI2N,
  HDR_BGRA8888,
  X360_DST16,
  X360_DST24,
  X360_DST24F,
}

export interface ImageFormatInfo {
  name: string;
  bitsPerPixel: number;
  bytesPerPixel: number;
  rBits: number;
  gBits: number;
  bBits: number;
  aBits: number;
  isCompressed: boolean;
  isSupported: boolean;
}

// [name, bpp, bytes, r, g, b, a, compressed, supported]
const TABLE: [string, number, number, number, number, number, number, boolean, boolean][] = [
  ['RGBA8888', 32, 4, 8, 8, 8, 8, false, true],
  ['ABGR8888', 32, 4, 8, 8, 8, 8, false, true],
  ['RGB888', 24, 3, 8, 8, 8, 0, false, true],
  ['BGR888', 24, 3, 8, 8, 8, 0, false, true],
  ['RGB565', 16, 2, 5, 6, 5, 0, false, true],
  ['I8', 8, 1, 0, 0, 0, 0, false, true],
  ['IA88', 16, 2, 0, 0, 0, 8, false, true],
  ['P8', 8, 1, 0, 0, 0, 0, false, false],
  ['A8', 8, 1, 0, 0, 0, 8, false, true],
  ['RGB888 Bluescreen', 24, 3, 8, 8, 8, 0, false, true],
  ['BGR888 Bluescreen', 24, 3, 8, 8, 8, 0, false, true],
  ['ARGB8888', 32, 4, 8, 8, 8, 8, false, true],
  ['BGRA8888', 32, 4, 8, 8, 8, 8, false, true],
  ['DXT1', 4, 0, 0, 0, 0, 0, true, true],
  ['DXT3', 8, 0, 0, 0, 0, 8, true, true],
  ['DXT5', 8, 0, 0, 0, 0, 8, true, true],
  ['BGRX8888', 32, 4, 8, 8, 8, 0, false, true],
  ['BGR565', 16, 2, 5, 6, 5, 0, false, true],
  ['BGRX5551', 16, 2, 5, 5, 5, 0, false, true],
  ['BGRA4444', 16, 2, 4, 4, 4, 4, false, true],
  ['DXT1 One Bit Alpha', 4, 0, 0, 0, 0, 1, true, true],
  ['BGRA5551', 16, 2, 5, 5, 5, 1, false, true],
  ['UV88', 16, 2, 8, 8, 0, 0, false, true],
  ['UVWQ8888', 32, 4, 8, 8, 8, 8, false, true],
  ['RGBA16161616F', 64, 8, 16, 16, 16, 16, false, true],
  ['RGBA16161616', 64, 8, 16, 16, 16, 16, false, true],
  ['UVLX8888', 32, 4, 8, 8, 8, 8, false, true],
  ['R32F', 32, 4, 32, 0, 0, 0, false, true],
  ['RGB323232F', 96, 12, 32, 32, 32, 0, false, true],
  ['RGBA32323232F', 128, 16, 32, 32, 32, 32, false, true],
  ['nVidia DST16', 16, 2, 0, 0, 0, 0, false, true],
  ['nVidia DST24', 24, 3, 0, 0, 0, 0, false, true],
  ['nVidia INTZ', 32, 4, 0, 0, 0, 0, false, true],
  ['nVidia RAWZ', 32, 4, 0, 0, 0, 0, false, true],
  ['ATI DST16', 16, 2, 0, 0, 0, 0, false, true],
  ['ATI DST24', 24, 3, 0, 0, 0, 0, false, true],
  ['nVidia NULL', 32, 4, 0, 0, 0, 0, false, true],
  ['ATI1N', 4, 0, 0, 0, 0, 0, true, true],
  ['ATI2N', 8, 0, 0, 0, 0, 0, true, true],
  ['HDR_BGRA8888', 32, 4, 8, 8, 8, 8, false, true],
];

export function getImageFormatInfo(fmt: number): ImageFormatInfo {
  const t = TABLE[fmt] ?? TABLE[0];
  return {
    name: t[0], bitsPerPixel: t[1], bytesPerPixel: t[2],
    rBits: t[3], gBits: t[4], bBits: t[5], aBits: t[6],
    isCompressed: t[7], isSupported: t[8],
  };
}

export function imageFormatName(fmt: number): string {
  if (fmt < 0 || fmt >= TABLE.length) return `Unknown(${fmt})`;
  return TABLE[fmt][0];
}
