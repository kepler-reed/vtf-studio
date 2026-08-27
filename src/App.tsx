import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  parseVTF, extractImageData, getMipDimensions, describeFlags, listMips, type VTF,
} from './lib/vtf/parser';
import { decodeToRGBA } from './lib/vtf/decoder';
import { getImageFormatInfo, imageFormatName, ImageFormat } from './lib/vtf/formats';
import { buildVTF, rgbaToPNG } from './lib/vtf/writer';
import { parseKVD } from './lib/vtf/kvd';
import { parseVMT, stringifyVMT, type VMT } from './lib/vmt/parser';
import { copyBytesToClipboard, copyPNGToClipboard, readClipboard, bytesToBase64 } from './lib/clipboard';
import { newId, type FileEntry } from './types/file';
import CanvasView from './components/CanvasView';
import CubemapView from './components/CubemapView';
import VMTViewer from './components/VMTViewer';
import LineSidebar from './components/LineSidebar';
import Toast from './components/Toast';
import { useI18n, useTheme, type Lang } from './hooks';
import { LANGS } from './i18n';
import './App.css';

type ChannelMode = 'rgba' | 'red' | 'green' | 'blue' | 'alpha';
const FACE_NAMES = ['+X', '-X', '+Y', '-Y', '+Z', '-Z'];
const EXPORT_FORMATS = [ImageFormat.DXT5, ImageFormat.DXT1, ImageFormat.DXT1_ONEBITALPHA, ImageFormat.RGBA8888, ImageFormat.BGRA8888, ImageFormat.RGB888];

function applyChannel(rgba: Uint8Array, mode: ChannelMode): Uint8Array {
  if (mode === 'rgba') return rgba;
  const out = new Uint8Array(rgba.length);
  const chan = mode === 'red' ? 0 : mode === 'green' ? 1 : mode === 'blue' ? 2 : 3;
  for (let i = 0; i < rgba.length; i += 4) {
    const v = rgba[i + chan];
    out[i] = v; out[i + 1] = v; out[i + 2] = v; out[i + 3] = 255;
  }
  return out;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function baseName(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

function download(bytes: Uint8Array, name: string, mime: string) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function formatExportName(f: number, lang: Lang): string {
  const map: Record<number, Record<Lang, string>> = {
    [ImageFormat.DXT5]: { ru: 'DXT5 (альфа)', en: 'DXT5 (alpha)', de: 'DXT5 (Alpha)', tr: 'DXT5 (alfa)' },
    [ImageFormat.DXT1]: { ru: 'DXT1 (без альфы)', en: 'DXT1 (no alpha)', de: 'DXT1 (ohne Alpha)', tr: 'DXT1 (alfa yok)' },
    [ImageFormat.DXT1_ONEBITALPHA]: { ru: 'DXT1 (1-бит альфа)', en: 'DXT1 (1-bit alpha)', de: 'DXT1 (1-Bit Alpha)', tr: 'DXT1 (1-bit alfa)' },
    [ImageFormat.RGBA8888]: { ru: 'RGBA8888', en: 'RGBA8888', de: 'RGBA8888', tr: 'RGBA8888' },
    [ImageFormat.BGRA8888]: { ru: 'BGRA8888', en: 'BGRA8888', de: 'BGRA8888', tr: 'BGRA8888' },
    [ImageFormat.RGB888]: { ru: 'RGB888', en: 'RGB888', de: 'RGB888', tr: 'RGB888' },
  };
  return map[f]?.[lang] ?? 'DXT5';
}

// decode full frame (mip0) for a vtf
function decodeFrame(vtf: VTF, frame: number, face: number, mip = 0): { rgba: Uint8Array; w: number; h: number } {
  const dim = getMipDimensions(vtf, mip);
  const raw = extractImageData(vtf, frame, face, mip);
  return { rgba: decodeToRGBA(raw, dim.w, dim.h, vtf.imageFormat), w: dim.w, h: dim.h };
}
export default function App() {
  const { t, lang, setLang } = useI18n();
  const { mode, setMode, accent, setAccent, accents } = useTheme();

  const [files, setFiles] = useState<FileEntry[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [mip, setMip] = useState(0);
  const [face, setFace] = useState(0);
  const [channel, setChannel] = useState<ChannelMode>('rgba');
  const [animFrame, setAnimFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fps, setFps] = useState(12);

  const [showSettings, setShowSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exportFormat, setExportFormat] = useState<number>(ImageFormat.DXT5);
  const [exportMips, setExportMips] = useState(true);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const addFile = useCallback((entry: FileEntry) => {
    setFiles((prev) => {
      if (prev.some((f) => f.name === entry.name && f.kind === entry.kind)) return prev;
      const next = [...prev, entry];
      setActiveId(entry.id);
      return next;
    });
  }, []);

  const importBytes = useCallback(async (name: string, buf: ArrayBuffer, kind?: FileEntry['kind']) => {
    try {
      const u8new = new Uint8Array(buf);
      const lower = name.toLowerCase();
      if (kind === 'vmt' || lower.endsWith('.vmt')) {
        const text = new TextDecoder().decode(u8new);
        const vmt = parseVMT(text);
        addFile({ id: newId(), name, kind: 'vmt', size: buf.byteLength, vmt, vmtText: text });
        return;
      }
      if (kind === 'image' || /\.(png|jpe?g|gif|webp|bmp)$/.test(lower)) {
        const blob = new Blob([buf], { type: 'image/' + (lower.split('.').pop() === 'png' ? 'png' : 'jpeg') });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
        addFile({
          id: newId(), name, kind: 'image', size: buf.byteLength, imageUrl: url,
          imageW: img.naturalWidth, imageH: img.naturalHeight,
        });
        return;
      }
      const v = parseVTF(buf);
      if (v.width === 0 || v.height === 0) throw new Error('empty');
      addFile({ id: newId(), name, kind: 'vtf', size: buf.byteLength, vtf: v, decodeCache: new Map() });
    } catch (e: any) {
      showToast(String(e?.message ?? e));
    }
  }, [addFile, showToast]);

  const onFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    for (const f of list) f.arrayBuffer().then((b) => importBytes(f.name, b)).catch(() => {});
    e.target.value = '';
  }, [importBytes]);

  useEffect(() => {
    let alive = true;
    fetch('demo.vtf').then((r) => r.arrayBuffer()).then((b) => {
      if (!alive) return;
      importBytes('demo.vtf', b);
    }).catch(() => {});
    return () => { alive = false; };
  }, [importBytes]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const list = Array.from(e.dataTransfer.files ?? []);
    if (!list.length) return;
    for (const f of list) f.arrayBuffer().then((b) => importBytes(f.name, b)).catch(() => {});
  }, [importBytes]);

  const active = files.find((f) => f.id === activeId) ?? files[files.length - 1] ?? null;

  useEffect(() => {
    setMip(0); setFace(0); setAnimFrame(0); setPlaying(false); setError(null);
  }, [activeId]);

  const frameCount = active?.vtf ? Math.max(active.vtf.frames, 1) : 0;
  const faceCount = active?.vtf ? active.vtf.faceCount : 0;
  const isCube = faceCount === 6;
  const mips = active?.vtf ? listMips(active.vtf) : [];

  useEffect(() => {
    if (active?.vtf) {
      if (face >= active.vtf.faceCount) setFace(0);
      if (mip >= active.vtf.mipCount) setMip(0);
    }
  }, [active, face, mip]);

  useEffect(() => {
    if (!playing || !active?.vtf || frameCount <= 1) return;
    const id = setInterval(() => {
      setAnimFrame((f) => (f + 1) % frameCount);
    }, 1000 / fps);
    return () => clearInterval(id);
  }, [playing, active, frameCount, fps]);

  const decoded = useMemo(() => {
    if (!active?.vtf) return null;
    try {
      return decodeFrame(active.vtf, animFrame, face, mip);
    } catch { return null; }
  }, [active, animFrame, face, mip]);

  const cubeFaces = useMemo(() => {
    if (!active?.vtf || !isCube) return null;
    const dim = getMipDimensions(active.vtf, mip);
    const out: { rgba: Uint8Array; w: number; h: number; label: string }[] = [];
    for (let f = 0; f < 6; f++) {
      try {
        const d = decodeFrame(active.vtf, animFrame, f, mip);
        out.push({ rgba: d.rgba, w: d.w, h: d.h, label: FACE_NAMES[f] });
      } catch { /* skip */ }
    }
    return out.length ? out : null;
  }, [active, isCube, mip, animFrame]);

  const shown = decoded ? applyChannel(decoded.rgba, channel) : null;
  const flags = active?.vtf ? describeFlags(active.vtf.flags ?? 0) : [];
  const kv = active?.vtf?.kvData ? parseKVD(active.vtf.kvData) : [];
  const fmtInfo = active?.vtf ? getImageFormatInfo(active.vtf.imageFormat) : null;

  const activeIdx = files.findIndex((f) => f.id === active?.id);

  const removeFile = useCallback((id: string) => {
    setFiles((prev) => {
      const i = prev.findIndex((f) => f.id === id);
      if (i < 0) return prev;
      const next = prev.filter((f) => f.id !== id);
      if (activeId === id) {
        const fallback = next[Math.min(Math.max(i - 1, 0), next.length - 1)] ?? null;
        setActiveId(fallback ? fallback.id : null);
      }
      return next;
    });
  }, [activeId]);
  const doCopy = useCallback(async (which: 'vtf' | 'png') => {
    if (!active) return;
    if (active.kind === 'vtf' && active.vtf) {
      if (which === 'vtf') {
        const ok = await copyBytesToClipboard(new Uint8Array(active.vtf.data));
        showToast(ok ? t('toast.copied') : t('toast.clipboardFail'));
      } else if (decoded) {
        const ok = await copyPNGToClipboard(rgbaToPNG(decoded.rgba, decoded.w, decoded.h));
        showToast(ok ? t('toast.copied') : t('toast.clipboardFail'));
      }
    } else if (active.kind === 'vmt' && active.vmtText) {
      const ok = await copyBytesToClipboard(new TextEncoder().encode(active.vmtText));
      showToast(ok ? t('toast.copied') : t('toast.clipboardFail'));
    } else if (active.imageUrl) {
      try {
        const r = await fetch(active.imageUrl);
        const ok = await copyPNGToClipboard(new Uint8Array(await r.arrayBuffer()));
        showToast(ok ? t('toast.copied') : t('toast.clipboardFail'));
      } catch { showToast(t('toast.clipboardFail')); }
    }
  }, [active, decoded, showToast, t]);

  const doPaste = useCallback(async () => {
    const res = await readClipboard();
    if (res.kind === 'vtf' && res.bytes) { importBytes(res.name ?? 'pasted.vtf', res.bytes.buffer); showToast(t('toast.pasted')); }
    else if (res.kind === 'png' && res.bytes) { importBytes(res.name ?? 'pasted.png', res.bytes.buffer); showToast(t('toast.pasted')); }
    else showToast(t('toast.clipboardFail'));
  }, [importBytes, showToast, t]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.clipboardData?.files?.length) {
        for (const f of e.clipboardData.files) f.arrayBuffer().then((b) => importBytes(f.name, b)).catch(() => {});
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [importBytes]);

  const doExportPNG = useCallback(() => {
    if (!active) return;
    setBusy(true); setExportMsg(null);
    setTimeout(() => {
      try {
        const d = decoded ?? (active.vtf ? decodeFrame(active.vtf, 0, 0, 0) : null);
        if (!d) throw new Error('no data');
        download(rgbaToPNG(d.rgba, d.w, d.h), `${baseName(active.name)}.png`, 'image/png');
        setExportMsg('export.done');
      } catch (e: any) { setExportMsg(String(e?.message ?? e)); }
      finally { setBusy(false); }
    }, 20);
  }, [active, decoded]);

  const doExportVTF = useCallback(() => {
    if (!active?.vtf) return;
    setBusy(true); setExportMsg(null);
    setTimeout(() => {
      try {
        const d = decodeFrame(active.vtf!, animFrame, face, 0);
        const out = buildVTF(d.rgba, d.w, d.h, { format: exportFormat, generateMips: exportMips, flags: active.vtf!.flags });
        download(out, `${baseName(active.name)}.vtf`, 'application/octet-stream');
        setExportMsg('export.done');
      } catch (e: any) { setExportMsg(String(e?.message ?? e)); }
      finally { setBusy(false); }
    }, 20);
  }, [active, animFrame, face, exportFormat, exportMips]);

  const sidebarItems = useMemo(() => files.map((f, i) => ({ label: f.name, index: i })), [files]);

  const sidebarClick = useCallback((i: number) => {
    if (files[i]) setActiveId(files[i].id);
  }, [files]);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);
  return (
    <div className={`app ${mode === 'dark' ? '' : 'light'}`}>
      <header className="topbar">
        <div className="brand"><span className="logo">VTF</span><span className="brand-name">Studio</span></div>
        <div className="topbar-file" title={active?.name ?? ''}>{active?.name ?? '—'}</div>
        <div className="topbar-actions">
          <button className="icon-btn" onClick={() => doCopy('vtf')} title={t('copy.vtf')}>⧉</button>
          <button className="icon-btn" onClick={() => doCopy('png')} title={t('copy.png')}>🖼</button>
          <button className="icon-btn" onClick={doPaste} title={t('paste')}>📋</button>
          <button className="icon-btn" onClick={() => setShowSettings((s) => !s)} title={t('settings')}>⚙</button>
          <label className="btn file-btn">
            {t('open')}
            <input ref={fileInput} type="file" accept=".vtf,.vmt,.png,.jpg,.gif,.webp" multiple hidden onChange={onFileInput} />
          </label>
        </div>
      </header>

      <div className="body">
        <nav className="filebar">
          <div className="filebar-header">
            <span>{t('files')}</span>
            <button className="mini-btn" onClick={() => fileInput.current?.click()} title={t('file.import')}>+</button>
          </div>
          {files.length > 0 ? (
            <LineSidebar
              items={sidebarItems}
              accentColor="var(--accent)"
              textColor="var(--muted)"
              markerColor="var(--border)"
              defaultActive={activeIdx >= 0 ? activeIdx : null}
              onItemClick={sidebarClick}
              fontSize={0.82}
              markerLength={34}
              itemGap={9}
              proximityRadius={90}
              maxShift={14}
              showIndex={false}
            />
          ) : (
            <div className="filebar-empty">{t('files.empty')}</div>
          )}
        </nav>

        <main className="stage" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
          <div className="zone">
            {active?.kind === 'vtf' && shown && decoded ? (isCube && cubeFaces && channel === 'rgba' && mip === 0
              ? <CubemapView rgbaFaces={cubeFaces} />
              : <CanvasView rgba={shown} width={decoded.w} height={decoded.h} label={`${decoded.w}×${decoded.h}`} />)
            : active?.kind === 'vmt' ? (
              <div className="vmt-preview"><pre>{active.vmtText ?? ''}</pre></div>
            ) : active?.kind === 'image' && active.imageUrl ? (
              <img src={active.imageUrl} alt={active.name} className="stage-img" />
            ) : (
              <div className="drop-hint">
                <div className="drop-icon">⇩</div>
                <p>{t('file.drop')}</p>
                {error && <p className="error">{error}</p>}
              </div>
            )}
          </div>

          {active?.kind === 'vtf' && frameCount > 1 && (
            <div className="anim-controls">
              <div className="seg">
                <label>{t('anim.fps')}</label>
                <input type="range" min={1} max={30} value={fps} onChange={(e) => setFps(+e.target.value)} />
                <span className="fps-val">{fps}</span>
              </div>
              <button className={`icon-btn ${playing ? 'playing' : ''}`} onClick={() => setPlaying((p) => !p)} title={playing ? t('anim.pause') : t('anim.play')}>
                {playing ? '⏸' : '▶'}
              </button>
              <div className="seg">
                <label>{t('frame')}</label>
                <input type="range" min={0} max={frameCount - 1} value={animFrame}
                  onChange={(e) => { setAnimFrame(+e.target.value); setPlaying(false); }} />
                <span className="fps-val">{animFrame}</span>
              </div>
            </div>
          )}

          {active?.kind === 'vtf' && (
            <div className="controls">
              <div className="seg">
                <label>{t('channel')}</label>
                <select value={channel} onChange={(e) => setChannel(e.target.value as ChannelMode)}>
                  <option value="rgba">{t('channel.rgba')}</option>
                  <option value="red">{t('channel.red')}</option>
                  <option value="green">{t('channel.green')}</option>
                  <option value="blue">{t('channel.blue')}</option>
                  <option value="alpha">{t('channel.alpha')}</option>
                </select>
              </div>
              <div className="seg">
                <label>{t('mip')}</label>
                <select value={mip} onChange={(e) => setMip(+e.target.value)}>
                  {mips.map((m) => <option key={m.mip} value={m.mip}>{m.w}×{m.h}</option>)}
                </select>
              </div>
              {frameCount > 1 && !playing && (
                <div className="seg">
                  <label>{t('frame')}</label>
                  <select value={animFrame} onChange={(e) => { setAnimFrame(+e.target.value); setPlaying(false); }}>
                    {Array.from({ length: frameCount }, (_, i) => <option key={i} value={i}>{i}</option>)}
                  </select>
                </div>
              )}
              {isCube && (
                <div className="seg">
                  <label>{t('face')}</label>
                  <select value={face} onChange={(e) => setFace(+e.target.value)}>
                    {Array.from({ length: 6 }, (_, i) => <option key={i} value={i}>{FACE_NAMES[i]}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}
        </main>

        <aside className="sidebar">
          {showSettings && (
            <div className="settings">
              <h3 className="side-title">{t('lang.title')}</h3>
              <div className="seg-row">
                {LANGS.map((l) => (
                  <button key={l.code} className={`chip-btn ${lang === l.code ? 'active' : ''}`} onClick={() => setLang(l.code)}>{l.flag} {l.label}</button>
                ))}
              </div>
              <h3 className="side-title">{t('theme.title')}</h3>
              <div className="seg-row">
                <button className={`chip-btn ${mode === 'dark' ? 'active' : ''}`} onClick={() => setMode('dark')}>🌙 {t('theme.dark')}</button>
                <button className={`chip-btn ${mode === 'light' ? 'active' : ''}`} onClick={() => setMode('light')}>☀ {t('theme.light')}</button>
              </div>
              <h3 className="side-title">{t('accent.title')}</h3>
              <div className="seg-row accent-row">
                {accents.map((a) => (
                  <button key={a} className={`chip-btn ${accent === a ? 'active' : ''}`} data-accent={a} onClick={() => setAccent(a)}>{a}</button>
                ))}
              </div>
            </div>
          )}

          {!showSettings && active?.kind === 'vtf' && active.vtf && (
            <>
              <h3 className="side-title">{t('export.header')}</h3>
              <div className="export-panel">
                <label className="field-label">{t('export.format')}</label>
                <select value={exportFormat} onChange={(e) => setExportFormat(+e.target.value)}>
                  {EXPORT_FORMATS.map((f) => <option key={f} value={f}>{formatExportName(f, lang)}</option>)}
                </select>
                <label className="check">
                  <input type="checkbox" checked={exportMips} onChange={(e) => setExportMips(e.target.checked)} />
                  {t('export.mips')}
                </label>
                <button className="btn block" onClick={doExportPNG} disabled={busy}>{busy ? t('export.processing') : t('export.png')}</button>
                <button className="btn block" onClick={doExportVTF} disabled={busy}>{busy ? t('export.processing') : t('export.vtf')}</button>
                {exportMsg && <p className="export-msg">{exportMsg.startsWith('-') ? exportMsg : t(exportMsg)}</p>}
              </div>

              <h3 className="side-title">{t('file.params')}</h3>
              <dl className="props">
                <dt>{t('prop.engine')}</dt><dd>VTF {active.vtf.versionMajor}.{active.vtf.versionMinor}</dd>
                <dt>{t('prop.size')}</dt><dd>{active.vtf.width} × {active.vtf.height}{active.vtf.depth > 1 ? ` × ${active.vtf.depth}` : ''}</dd>
                <dt>{t('prop.format')}</dt><dd>{imageFormatName(active.vtf.imageFormat)} <span className="muted">({fmtInfo?.bitsPerPixel} bpp)</span></dd>
                <dt>{t('prop.mips')}</dt><dd>{active.vtf.mipCount}</dd>
                <dt>{t('prop.frames')}</dt><dd>{active.vtf.frames}</dd>
                <dt>{t('prop.faces')}</dt><dd>{isCube ? '6' : '1'}</dd>
                <dt>{t('prop.filesize')}</dt><dd>{fmtBytes(active.vtf.fileSize)}</dd>
                <dt>{t('prop.bump')}</dt><dd>{active.vtf.bumpScale.toFixed(3)}</dd>
                <dt>{t('prop.reflect')}</dt>
                <dd>
                  <span style={{ color: 'var(--ch-r)' }}>{active.vtf.reflectivity[0].toFixed(3)}</span>
                  <span style={{ color: 'var(--ch-g)' }}> {active.vtf.reflectivity[1].toFixed(3)}</span>
                  <span style={{ color: 'var(--ch-b)' }}> {active.vtf.reflectivity[2].toFixed(3)}</span>
                </dd>
              </dl>

              <h3 className="side-title">{t('sidebar.flags')}</h3>
              {flags.length
                ? <div className="flags">{flags.map((f) => <span key={f} className="chip">{f}</span>)}</div>
                : <p className="muted">{t('meta.none')}</p>}

              {kv.length > 0 && (
                <>
                  <h3 className="side-title">{t('sidebar.kvd')}</h3>
                  <ul className="res-list">{kv.map((p, i) => <li key={i}><span className="res-name">{p.key}</span><span className="muted">{p.value}</span></li>)}</ul>
                </>
              )}

              <h3 className="side-title">{t('sidebar.resources')}</h3>
              {active.vtf.resources.entries.length
                ? <ul className="res-list">{active.vtf.resources.entries.map((r, i) => (
                    <li key={i}><span className="res-name">{r.name}</span><span className="muted">0x{r.type.toString(16).padStart(6, '0')}</span></li>))}</ul>
                : <p className="muted">{t('meta.none')}</p>}
            </>
          )}

          {!showSettings && active?.kind === 'vmt' && active.vmt && (
            <>
              <h3 className="side-title">{t('vmt.title')}</h3>
              <VMTViewer vmt={active.vmt} t={t} />
              <button className="btn block" onClick={() => doCopy('vtf')}>{t('vmt.copy')}</button>
            </>
          )}

          {!showSettings && active?.kind === 'image' && (
            <>
              <h3 className="side-title">{t('img.title')}</h3>
              <dl className="props">
                <dt>{t('prop.size')}</dt><dd>{active.imageW} × {active.imageH}</dd>
                <dt>{t('prop.filesize')}</dt><dd>{fmtBytes(active.size)}</dd>
              </dl>
            </>
          )}

          {!showSettings && !active && <div className="side-empty">—</div>}
        </aside>
      </div>

      <Toast message={toast} />
    </div>
  );
}
