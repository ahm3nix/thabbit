import { usePathname } from 'expo-router';

import { useReaderDark } from '@/state/themePrefs';
import { sectionOf, useTheme, type Theme } from '@/theme';

/**
 * The theme for what surrounds the screens: the tab bar, the status bar, the
 * stack's headers. The same as the app's, except over a reader switched to dark
 * on its own, where a light bar under a black page would be the brightest thing
 * on the screen.
 */
export function useShellTheme(): Theme {
  const readerDark = useReaderDark();
  const path = usePathname();
  return useTheme(readerDark && sectionOf(path.replace(/^\//, '')) === 'read' ? 'read' : undefined);
}
