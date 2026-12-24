import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable } from 'react-native';

import { useT } from '@/state/langPrefs';
import { useTheme } from '@/theme';

/**
 * The search button, where there is something to search.
 *
 * It sat in the header of every tab until 2026-10-16, and nowhere near the two
 * things it searches: "why search bar is everywhere except these two — for
 * these, Qur'an and Hadith, we made the search bar". So it is in the reader's
 * top bar and on the Hadith screens, and opens on the matching side.
 */
export function HeaderSearch({ tab }: { tab: 'quran' | 'hadith' }) {
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('nav.search')}
      hitSlop={8}
      onPress={() => router.push({ pathname: '/search', params: { tab } })}
      style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}>
      <Ionicons name="search-outline" size={20} color={t.textDim} />
    </Pressable>
  );
}
