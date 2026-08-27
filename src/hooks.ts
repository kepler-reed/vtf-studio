import { useCallback, useEffect, useState } from 'react';
import { LANGS, detectLang, translate, type Lang } from './i18n';

/** Reads a persisted value from localStorage (or a default). */
function readLS<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}

// ---- i18n ----
export function useI18n() {
  const [lang, setLang] = useState<Lang>(() => readLS<Lang | null>('vtf.lang', null) ?? detectLang());

  useEffect(() => {
    try { localStorage.setItem('vtf.lang', JSON.stringify(lang)); } catch {}
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback((key: string) => translate(lang, key), [lang]);

  return { lang, setLang, t, langs: LANGS };
}

export type { Lang };

// ---- theme / accent ----
export type ThemeMode = 'dark' | 'light';
export type Accent = 'blue' | 'violet' | 'green' | 'orange';

const ACCENTS: Record<Accent, [string, string]> = {
  blue: ['#4ea1ff', '#7c5cff'],
  violet: ['#a855f7', '#ec4899'],
  green: ['#22c55e', '#14b8a6'],
  orange: ['#f97316', '#f43f5e'],
};

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(() => readLS<ThemeMode>('vtf.theme', 'dark'));
  const [accent, setAccent] = useState<Accent>(() => readLS<Accent>('vtf.accent', 'blue'));

  useEffect(() => {
    try { localStorage.setItem('vtf.theme', JSON.stringify(mode)); } catch {}
    try { localStorage.setItem('vtf.accent', JSON.stringify(accent)); } catch {}
    const root = document.documentElement;
    root.dataset.theme = mode;
    const [a, b] = ACCENTS[accent];
    root.style.setProperty('--accent', a);
    root.style.setProperty('--accent-2', b);
  }, [mode, accent]);

  return { mode, setMode, accent, setAccent, accents: Object.keys(ACCENTS) as Accent[] };
}
