// Clipboard helpers: copy/paste a VTF (as base64 payload with a marker) and
// copy the current frame as PNG (native image/png for image editors).

const PREFIX = 'VTFSTUDIO\u0000';

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)) as unknown as number[]);
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function copyBytesToClipboard(bytes: Uint8Array): Promise<boolean> {
  const b64 = PREFIX + bytesToBase64(bytes);
  try {
    await navigator.clipboard.writeText(b64);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = b64;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

export async function copyPNGToClipboard(pngBytes: Uint8Array): Promise<boolean> {
  const blob = new Blob([pngBytes], { type: 'image/png' });
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

interface PasteResult {
  kind: 'vtf' | 'png' | 'text' | 'empty';
  bytes?: Uint8Array;
  name?: string;
  text?: string;
}

export async function readClipboard(): Promise<PasteResult> {
  try {
    const text = await navigator.clipboard.readText();
    if (text && text.startsWith(PREFIX)) {
      const b64 = text.slice(PREFIX.length);
      try {
        return { kind: 'vtf', bytes: base64ToBytes(b64), name: 'clipboard.vtf' };
      } catch { /* fallthrough */ }
    }
    const items = await navigator.clipboard.read();
    for (const item of items) {
      if (item.types.includes('image/png')) {
        const blob = await item.getType('image/png');
        const buf = await blob.arrayBuffer();
        return { kind: 'png', bytes: new Uint8Array(buf), name: 'clipboard.png' };
      }
    }
    if (text) return { kind: 'text', text };
    return { kind: 'empty' };
  } catch {
    return { kind: 'empty' };
  }
}
