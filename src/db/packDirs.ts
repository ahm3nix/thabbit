import { Directory, Paths } from 'expo-file-system';

import { isSafeHadithCode, isSafePackId } from '@/lib/langPacks';

/**
 * Where downloaded translations live, in one place. An id or code comes from a
 * download server, and `Paths.join` does not stop `..`, so an unsafe one
 * throws here instead of becoming a folder that is deleted and renamed.
 */
export const PACKS_ROOT = 'langpacks';

export function quranDir(id: string): Directory {
  if (!isSafePackId(id)) throw new Error('unsafe translation id');
  return new Directory(Paths.document, PACKS_ROOT, 'quran', id);
}

export function hadithDir(code: string): Directory {
  if (!isSafeHadithCode(code)) throw new Error('unsafe language code');
  return new Directory(Paths.document, PACKS_ROOT, 'hadith', code);
}
