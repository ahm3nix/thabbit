import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { setFavourite } from '@/db/favourites';
import { useSettings } from '@/db/settings';
import { favouritesFrom, FOLDERS_KEY, parseFolders } from '@/lib/favourites';
import { hapticSelect } from '@/lib/haptics';
import { pageOfAyah, surahEntry } from '@/lib/mushafNav';
import { parseTranslation, TRANSLATION_KEY, translationsOnly } from '@/lib/translation';
import { ayahText } from '@/quran/text';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { ArabicBlock, AyahMark, TafsirLink, TranslationLines } from '@/ui/dua';
import { Card, Empty } from '@/ui/kit';
import { FolderBar, inFilter, liveFilter, type FolderFilter } from '@/ui/FolderBar';
import { Screen } from '@/ui/Screen';

/**
 * Every starred ayah, filtered by category. A category is made from here or
 * from the ayah popup; renaming and deleting are here, under the chips, when
 * one is picked. Deleting a category keeps its ayahs starred.
 */
export default function FavouritesScreen() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const settings = useSettings();
  const [filter, setFilter] = useState<FolderFilter>('all');

  const folders = parseFolders(settings.get(FOLDERS_KEY));
  const all = favouritesFrom(settings);
  const langs = translationsOnly(parseTranslation(settings.get(TRANSLATION_KEY), lang), lang);
  const active = liveFilter(filter, folders);
  const shown = all.filter((f) => inFilter(active, f.folders));
  const hasUnsorted = all.some((f) => f.folders.length === 0);

  return (
    <Screen>
      <FolderBar
        kind="ayah"
        folders={folders}
        active={active}
        onFilter={setFilter}
        hasUnsorted={hasUnsorted}
        deleteHint={tr('fav.deleteHint')}
      />

      {!all.length ? <Empty>{tr('fav.none')}</Empty> : !shown.length ? <Empty>{tr('fav.noneIn')}</Empty> : null}

      {shown.map(({ ref, folders: inFolders }) => {
        const text = ayahText(ref);
        const surah = surahEntry(ref.surah);
        const page = pageOfAyah(ref.surah, ref.ayah);
        const tags = folders.filter((f) => inFolders.includes(f.id)).map((f) => f.name);
        return (
          <Card key={`${ref.surah}:${ref.ayah}`}>
            <View style={styles.head}>
              <View style={styles.flex}>
                <Text style={[styles.title, { color: t.text }, dir]} numberOfLines={1}>
                  {lang === 'en' ? (surah?.name ?? '') : (surah?.nameAr ?? '')}
                </Text>
                <Text style={[styles.ref, { color: t.gold }]}>
                  {`${ref.surah}:${ref.ayah}${tags.length ? `  ·  ${tags.join(' · ')}` : ''}`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('fav.remove')}
                hitSlop={8}
                onPress={() => {
                  hapticSelect();
                  void setFavourite(ref, false);
                }}>
                <Ionicons name="star" size={22} color={t.gold} />
              </Pressable>
            </View>
            {text ? (
              <ArabicBlock size={text.ar.length < 160 ? 22 : 20}>
                {text.ar}
                <AyahMark n={ref.ayah} />
              </ArabicBlock>
            ) : null}
            <TranslationLines ayah={ref} langs={langs} />
            <View style={styles.links}>
              {page ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={6}
                  onPress={() => router.push(`/read?page=${page}&from=favourites`)}
                  style={styles.open}>
                  <Ionicons name="book-outline" size={16} color={t.leaf} />
                  <Text style={[styles.openText, { color: t.leaf }]}>{tr('fav.open')}</Text>
                </Pressable>
              ) : null}
              <TafsirLink ayah={ref} />
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  title: { fontSize: font.md, fontWeight: '700' },
  ref: { fontFamily: fonts.mono, fontSize: font.xs, fontWeight: '700' },
  links: { flexDirection: 'row', alignItems: 'center', gap: space.lg, flexWrap: 'wrap' },
  open: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  openText: { fontSize: font.sm, fontWeight: '700' },
});
