import type { VTF } from '../lib/vtf/parser';
import type { VMT } from '../lib/vmt/parser';

export type FileKind = 'vtf' | 'vmt' | 'image';

export interface FileEntry {
  id: string;
  name: string;
  kind: FileKind;
  size: number;
  // vtf-specific
  vtf?: VTF;
  decodeCache?: Map<string, { rgba: Uint8Array; w: number; h: number }>;
  // vmt-specific
  vmt?: VMT;
  vmtText?: string;
  // image-specific (png/jpg loaded via createImageBitmap / data url)
  imageUrl?: string;
  imageW?: number;
  imageH?: number;
  // precomputed thumbnail color for sidebar
  thumb?: string;
}

let seq = 0;
export function newId(): string { return `f${++seq}_${Date.now().toString(36)}`; }
