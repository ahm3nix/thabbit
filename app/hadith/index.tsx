import { useRouter, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { BOOK_NAME, BOOKS, bookTotal, chaptersOf } from '@/lib/hadith';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { HadithCategoryCard, useHadithTracking } from '@/ui/HadithCategoryCard';
import { Button, SectionHeader } from '@/ui/kit';
import { NavRow } from '@/ui/NavRow';
import { Screen } from '@/ui/Screen';

/**
 * The Hadith section: your tracking categories (2026-10-21), then one box per
 * book — an-Nawawi's Forty, then the seven large books added on 2026-10-03.
 */
export default function HadithScreen() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const tracking = useHadithTracking();
  return (
    <Screen>
      {/* Tracking first: it is where you carry on from. */}
      <SectionHeader>{tr('htrack.section')}</SectionHeader>
      <View style={styles.list}>
        {tracking.map((h) => (
          <HadithCategoryCard key={h.category.id} s={h} />
        ))}
        <Button
          label={tr('htrack.new')}
          icon="add-outline"
          variant="ghost"
          onPress={() => router.push({ pathname: '/hadith/category/[id]', params: { id: 'new' } })}
        />
      </View>

      {IS_PUBLIC_EDITION ? (
        <View style={styles.list}>
          <NavRow
            icon="library-outline"
            title={tr('nav.collection')}
            sub={tr('collection.sub')}
            onPress={() => router.push('/hadith/collection' as Href)}
          />
        </View>
      ) : null}
      <SectionHeader>{tr('htrack.books')}</SectionHeader>
      <View style={styles.list}>
        {BOOKS.map((book) => (
          <NavRow
            key={book}
            icon="book-outline"
            title={tr(BOOK_NAME[book].key)}
            tag={lang === 'en' ? BOOK_NAME[book].ar : undefined}
            sub={
              book === 'nawawi'
                ? tr(IS_PUBLIC_EDITION ? 'hadith.nawawiSubPublic' : 'hadith.nawawiSub')
                : tr('hadith.bookSub', { count: bookTotal(book), chapters: chaptersOf(book).length })
            }
            onPress={() => router.push({ pathname: '/hadith/[book]', params: { book } })}
          />
        ))}
      </View>
      <Text style={[styles.source, { color: t.textDim }, dir]}>{tr(IS_PUBLIC_EDITION ? 'hadith.booksSourcePublic' : 'hadith.booksSource')}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm, paddingTop: space.md },
  source: { fontSize: font.xs, marginTop: space.lg },
});
