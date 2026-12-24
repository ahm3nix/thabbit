import { pageInfo } from '@/lib/mushaf';

import { surahText, type SurahText } from './gen';

/**
 * The bundled Qur'an text and its three translations, by ayah.
 *
 * Each surah is its own module, built the first time it is asked for and kept
 * after that — see `scripts/build-quran.py`.
 */

export type AyahRef = { surah: number; ayah: number };

const cache = new Map<number, SurahText>();

export function surah(id: number): SurahText | undefined {
  let s = cache.get(id);
  if (!s) {
    s = surahText(id);
    if (s) cache.set(id, s);
  }
  return s;
}

export type AyahText = { ar: string; mu: string; en: string; ur: string };

export function ayahText({ surah: s, ayah: a }: AyahRef): AyahText | undefined {
  const t = surah(s);
  if (!t || a < 1 || a > t.ar.length) return undefined;
  return { ar: t.ar[a - 1], mu: t.mu[a - 1], en: t.en[a - 1], ur: t.ur[a - 1] };
}

/** Every ayah that starts on the given pages, in reading order. */
export function ayahsOnPages(pages: number[]): AyahRef[] {
  const out: AyahRef[] = [];
  for (const p of [...pages].sort((a, b) => a - b)) {
    for (const s of pageInfo(p)?.surahs ?? []) {
      for (let a = s.from; a <= s.to; a++) out.push({ surah: s.id, ayah: a });
    }
  }
  return out;
}

export function ayahCountOf(id: number): number {
  return surah(id)?.ar.length ?? 0;
}

export const refKey = ({ surah: s, ayah: a }: AyahRef) => `${s}:${a}`;

export function parseRef(key: string | undefined): AyahRef | undefined {
  const m = /^(\d{1,3}):(\d{1,3})$/.exec(key ?? '');
  if (!m) return undefined;
  const ref = { surah: Number(m[1]), ayah: Number(m[2]) };
  return ayahText(ref) ? ref : undefined;
}

/** The ayah after or before, crossing into the next or previous surah. */
export function stepAyah(ref: AyahRef, by: 1 | -1): AyahRef | undefined {
  const count = ayahCountOf(ref.surah);
  if (by === 1) {
    if (ref.ayah < count) return { surah: ref.surah, ayah: ref.ayah + 1 };
    return ref.surah < 114 ? { surah: ref.surah + 1, ayah: 1 } : undefined;
  }
  if (ref.ayah > 1) return { surah: ref.surah, ayah: ref.ayah - 1 };
  return ref.surah > 1 ? { surah: ref.surah - 1, ayah: ayahCountOf(ref.surah - 1) } : undefined;
}

/** Arabic-Indic digits for an ayah marker, which is part of the Arabic text's own furniture. */
export function arabicNumber(n: number): string {
  return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}
