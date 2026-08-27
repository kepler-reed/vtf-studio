// VMT (Valve Material) parser + light writer. Supports the common standalone
// vmt syntax: shader, {} groups, and key "value" pairs + comments // ...
export interface VMTValue { key: string; value: string; type: 'string' | 'number' | 'verbatim'; }
export interface VMTGroup { name: string; entries: VMTValue[]; }
export interface VMT {
  shader: string;
  root: VMTValue[];
  groups: VMTGroup[];
  rawText: string;
}

// Tokenizer for VMT: handles "quoted strings", { }, // comments, $identifiers.
function tokenize(src: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '#') { while (i < n && src[i] !== '\n') i++; continue; } // preprocessor line -> skip
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '{' || c === '}') { tokens.push(c); i++; continue; }
    if (c === '"') {
      let j = i + 1;
      let str = '';
      while (j < n && src[j] !== '"') { if (src[j] === '\\' && j + 1 < n) { str += src[j + 1]; j += 2; } else { str += src[j]; j++; } }
      i = j + 1;
      tokens.push(str);
      continue;
    }
    let j = i;
    while (j < n && !/\s/.test(src[j]) && src[j] !== '{' && src[j] !== '}' && src[j] !== '"') j++;
    tokens.push(src.slice(i, j));
    i = j;
  }
  return tokens;
}

function toNumber(s: string): number | null {
  const f = Number(s);
  return Number.isFinite(f) ? f : null;
}

export function parseVMT(text: string): VMT {
  const tokens = tokenize(text);
  const out: VMT = { shader: '', root: [], groups: [], rawText: text };
  let i = 0;
  // first non-brace token is the shader name
  while (i < tokens.length && tokens[i] !== '{') {
    if (tokens[i] !== '}') { out.shader = tokens[i]; break; }
    i++;
  }
  // Now walk key/value pairs; a "key {" begins a group.
  // VMT is a flat set: $key "value" with nested {} for certain shaders.
  i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (t === '{') { i++; continue; }
    if (t === '}') { i++; continue; }
    // is this a group header? look ahead: next token might be '{'
    const next = tokens[i + 1];
    if (next === '{') {
      // group with name t
      const g: VMTGroup = { name: t, entries: [] };
      let j = i + 2;
      while (j < tokens.length && tokens[j] !== '}') {
        const k = tokens[j];
        const v = tokens[j + 1];
        if (k !== '{' && k !== '}') {
          const num = toNumber(v ?? '');
          g.entries.push({ key: k, value: v ?? '', type: num !== null ? 'number' : 'string' });
          j += 2;
        } else j++;
      }
      out.groups.push(g);
      i = j + 1;
      continue;
    }
    // plain key/value
    const k = t;
    const v = tokens[i + 1];
    if (k && v !== undefined) {
      const num = toNumber(v);
      out.root.push({ key: k, value: v, type: num !== null ? 'number' : k.startsWith('$') ? 'verbatim' : 'string' });
      i += 2;
    } else i++;
  }
  return out;
}

// Convenience: get a root value by key (with $ stripped).
export function vmtValue(vmt: VMT, key: string): string | undefined {
  const k = key.startsWith('$') ? key : '$' + key;
  for (const v of vmt.root) if (v.key === k) return v.value;
  return undefined;
}

export function hasAlphaProp(vmt: VMT): boolean {
  return !!vmtValue(vmt, '$translucent') || !!vmtValue(vmt, '$alphatest');
}

// Render a VMT back to text (pretty).
export function stringifyVMT(vmt: VMT): string {
  const lines: string[] = [];
  lines.push(`"${vmt.shader}"`);
  lines.push('{');
  for (const v of vmt.root) lines.push(`\t${v.key} "${v.value}"`);
  for (const g of vmt.groups) {
    lines.push(`\t"${g.name}"`);
    lines.push('\t{');
    for (const e of g.entries) lines.push(`\t\t${e.key} "${e.value}"`);
    lines.push('\t}');
  }
  lines.push('}');
  return lines.join('\n');
}
