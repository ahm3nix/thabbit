import { systemPath } from '@/lib/systemPath';

/**
 * Where a link that opens the app goes, before the router sees it. The rules
 * are in `src/lib/systemPath.ts`: a tapped backup file (`content://`) goes to
 * the backup screen, and a link to the reader cannot make it record.
 * Expo's rule for this file: never throw, whatever `path` turns out to be.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return systemPath(path);
  } catch {
    return path;
  }
}
