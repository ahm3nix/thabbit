import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';

import { chapterHadith, useHadithRead } from '@/db/hadithBooks';
import { useSettings } from '@/db/settings';
import {
  chapterTitleFor,
  chaptersOf,
  HADITH_TRANSLATION_KEY,
  hadithFavKey,
  isDbBook,
  parseHadithLangs,
  type DbBookId,
} from '@/lib/hadith';
import { useLang, useT } from '@/state/langPrefs';
import { space } from '@/theme';
import { BookHadithRow, HadithLangChips, HadithWaiting } from '@/ui/hadith';
import { Screen } from '@/ui/Screen';

/**
 * One chapter of a large book, its hadith in order. A FlatList, not the
 * screen's ScrollView: Muslim's longest chapters run to hundreds of hadith.
 */
export default function HadithChapterScreen() {
  const { book, ch } = useLocalSearchParams<{ book: string; ch: string }>();
  if (!isDbBook(book)) return <Screen />;
  return <Chapter book={book} ch={Number(ch)} />;
}

function Chapter({ book, ch }: { book: DbBookId; ch: number }) {
  const tr = useT();
  const lang = useLang();
  const router = useRouter();
  const settings = useSettings();
  const chapter = chaptersOf(book).find((c) => c.ch === ch);
  const { data, error, retry } = useHadithRead(() => chapterHadith(book, ch), `${book}:${ch}`);
  // The same chips as the chapter list and the hadith screen: one choice for
  // the whole of the hadith section, so a chapter opens in the language its
  // list was showing.
  const langs = parseHadithLangs(settings.get(HADITH_TRANSLATION_KEY), lang);
  // A group the source left unfiled has no name; it is titled by its numbers.
  const title =
    (chapter && chapterTitleFor(chapter, langs)) ||
    (chapter ? tr('hadith.chapterSub', { first: chapter.first, last: chapter.last }) : '');

  return (
    <Screen scroll={false}>
      <Stack.Screen options={{ title }} />
      {data ? (
        <FlatList
          data={data}
          keyExtractor={(h) => h.num}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.chips}>
              <HadithLangChips langs={langs} book={book} />
            </View>
          }
          initialNumToRender={10}
          windowSize={7}
          renderItem={({ item: h }) => (
            <BookHadithRow
              h={h}
              starred={settings.has(hadithFavKey({ book, n: Number(h.num) }))}
              langs={langs}
              onPress={() => router.push({ pathname: '/hadith/[book]/[n]', params: { book, n: h.num } })}
            />
          )}
        />
      ) : (
        <>
          <View style={[styles.chips, styles.pad]}>
            <HadithLangChips langs={langs} book={book} />
          </View>
          <HadithWaiting error={error} retry={retry} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm, paddingTop: space.md, paddingBottom: space.xl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingBottom: space.xs },
  pad: { paddingTop: space.md },
});
