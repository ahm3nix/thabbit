import { systemPath } from '@/lib/systemPath';

/**
 * Where a link that opens the app goes, before the router sees it. The rules
 * are in `src/lib/systemPath.ts`: a tapped backup file (`content://`) goes to
 * the backup screen, and no link can make the reader record.
 * Expo's rule for this file: never throw, whatever `path` turns out to be.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  // Expo Go opens the app itself with an `exp://` address, in development only.
  if (__DEV__ && /^exps?:/i.test(path)) return path;
  return systemPath(path);
}
