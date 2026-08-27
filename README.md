# VTF Studio

A modern web-based **Valve Texture Format (VTF) viewer and converter** — a React rework of the classic [VTFEdit](https://github.com/Sky-rym/VTFEdit-Reloaded) built entirely in TypeScript, no native code, no external runtimes.

> **Why?** VTFEdit is a 2003-era C++/.NET Win32 app. VTF Studio brings the same format support to the browser with a clean, animated interface, multi-file workflows, clipboard integration, and on-the-fly format conversion.

![built with](https://img.shields.io/badge/React-19-blue) ![ts](https://img.shields.io/badge/TypeScript-6-blueviolet) ![vite](https://img.shields.io/badge/Vite-8-yellow)

## ✨ Features

### 📦 Pure TypeScript VTF core
The entire VTF parsing/decoding stack is a self-contained TS port of VTFLib — no emscripten, no WASM, no dependencies:
- **VTF 7.0 – 7.5** header parsing: dimensions, flags, mipmaps, frames, faces (cubemaps), depth, reflectivity, bump scale, resource dictionary (CRC / LOD / TSO / KVD / Sheet)
- **DXT / BC decoders**: DXT1, DXT1 One-Bit-Alpha, DXT3, DXT5 (full BC1/BC2/BC3 with 4/3-color interpolation tables)
- **15+ raw formats**: RGBA8888, ABGR8888, RGB888, BGR888, RGB565, I8, IA88, A8, BGRA4444/5551, RGBA16161616F (half-float), R32F, RGB323232F, UV88, and more
- Accurate **mip-chain layout** (VTF stores mips smallest-first — reproduced exactly)

### 🔄 Convert & export
- **DXT1 / DXT5 compressors** (BC1/BC3) written in pure TS, with mipmap generation
- Convert to DXT5, DXT1, DXT1(1-bit alpha), RGBA8888, BGRA8888, RGB888
- **Export .vtf** or **.png** (self-contained PNG writer, no libs)
- Lossless round-trip for raw formats, tested byte-for-byte

### 🎞 Viewer
- Live **cubemap** grid (+X/−X/+Y/−Y/+Z/−Z)
- Per-**channel** inspection (Red / Green / Blue / Alpha)
- Mip, frame, and face selector
- **Animation playback** for multi-frame textures (FPS slider, play/pause)

### 📁 Multi-file & clipboard
- Drag & drop **many files at once** (VTF / VMT / images), animated file navigator sidebar
- **Copy / Paste** — copy a texture as VTF (portable base64) or as real PNG into the system clipboard; paste with `Ctrl+V`
- **VMT material parser** — shader, `$key "value"` parameters, nested blocks

### 🎨 Theming & i18n
- **Dark / light** themes, **4 accent colors** (blue/violet/green/orange), persisted in `localStorage`
- **🇷🇺 English 🇬🇧 Deutsch 🇩🇪 Türkçe 🇹🇷** — auto-detected, switchable

## 🚀 Quick start

```bash
npm install
npm run dev       # start dev server
```

Production build + preview:

```bash
npm run build
npm run preview
```

## 🧪 Tests

The VTF core is validated by an independent reference-encoded oracle:

```bash
npx tsx scripts/test-core.mjs    # parser + DXT/raw decoders + mip layout (14 tests)
npx tsx scripts/test-export.mjs  # encoder / writer / PNG round-trips (23+ tests)
```

## 📁 Project structure

```
src/
  App.tsx                 # main studio UI
  i18n.ts                 # RU/EN/DE/TR translations
  hooks.ts                # theme + i18n hooks
  lib/
    vtf/
      parser.ts           # VTF 7.0-7.5 parser (header, resources, layout)
      decoder.ts          # DXT1/3/5 + raw format decoders → RGBA
      encoder.ts          # BC1/BC3 compressors + mip generation
      writer.ts           # VTF + PNG writers
      formats.ts          # image format table
      kvd.ts              # Key-Value Data parser
    vmt/parser.ts         # VMT material parser
    clipboard.ts          # copy/paste helpers
  components/
    CanvasView.tsx        # RGBA → <canvas>
    CubemapView.tsx       # 6-face grid
    VMTViewer.tsx
    LineSidebar.tsx       # React Bits mouse-reactive navigation
```

## 📜 License

Original format logic derived from **VTFLib** (LGPL) and **VTFEdit** (GPL) by WereTech, Skyrym, misyltoad, Neil Jedrzejewski & Ryan Gregg. This project's TS reimplementation and UI are [MIT](./LICENSE) unless otherwise noted.

---

*Built for the Source (Half-Life 2 / Portal / CS:S / Garry's Mod) modding community.*
