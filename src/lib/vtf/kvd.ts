// Parse VTF Key-Value Data (KVD) resource — a UTF-8 text blob.
export interface KVPair {
  key: string;
  value: string;
}

export function parseKVD(bytes: ArrayBuffer | null): KVPair[] {
  if (!bytes || bytes.byteLength === 0) return [];
  const u8 = new Uint8Array(bytes);
  let end = u8.length;
  while (end > 0 && (u8[end - 1] === 0 || u8[end - 1] === 0x20 || u8[end - 1] === 0x0a || u8[end - 1] === 0x0d)) end--;
  let text: string;
  try {
    text = new TextDecoder('utf-8').decode(u8.subarray(0, end));
  } catch {
    text = String.fromCharCode.apply(null, Array.from(u8.subarray(0, end)));
  }
  const out: KVPair[] = [];
  const lines = text.split(/[\r\n]+/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/^"([^"]*)"\s+"?([^"]*?)"?$/);
    if (m) out.push({ key: m[1], value: m[2].replace(/^"|"$/g, '') });
    else {
      const sp = trimmed.indexOf(' ');
      if (sp > 0) out.push({ key: trimmed.slice(0, sp), value: trimmed.slice(sp + 1) });
      else out.push({ key: trimmed, value: '' });
    }
  }
  return out;
}
