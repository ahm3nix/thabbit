import { StyleSheet, View } from 'react-native';

import { useSettings } from '@/db/settings';
import { parseFolderIds } from '@/lib/favourites';
import { hapticSelect } from '@/lib/haptics';
import { hadithFavKey, type HadithRef } from '@/lib/hadith';
import { useT, useTextDir } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { FavouriteFolders } from '@/ui/FavouriteRow';
import { Button, Sheet } from '@/ui/kit';

/**
 * Which of his categories a starred hadith goes in. Asked the moment a hadith
 * is starred, and again when one is held on the favourites list (his ask of
 * 2026-11-22: "it should ask me first", and "I can move it from there"). With
 * none picked it simply stays under its book and chapter there.
 *
 * The chips are the same `FavouriteFolders` as under the star, so a category
 * made here is the same category everywhere.
 */
export function HadithFolderSheet({ hadith, onClose }: { hadith: HadithRef | null; onClose: () => void }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const settings = useSettings();
  const starKey = hadith ? hadithFavKey(hadith) : '';
  const picked = hadith ? parseFolderIds(settings.get(starKey) ?? '').length > 0 : false;
  return (
    <Sheet visible={hadith !== null} onClose={onClose}>
      {hadith ? (
        <View style={styles.body}>
          <Text style={[styles.title, { color: t.text }, dir]}>{tr('favHadith.askTitle')}</Text>
          <Text style={[styles.sub, { color: t.textDim }, dir]}>{tr('favHadith.askSub')}</Text>
          <FavouriteFolders starKey={starKey} kind="hadith" bare />
          <Button
            label={picked ? tr('common.done') : tr('favHadith.keepInBook')}
            variant={picked ? 'primary' : 'ghost'}
            onPress={() => {
              hapticSelect();
              onClose();
            }}
          />
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md },
  title: { fontSize: font.lg, fontWeight: '700' },
  sub: { fontSize: font.sm },
});
