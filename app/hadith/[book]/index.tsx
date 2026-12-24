import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useSettings } from '@/db/settings';
import {
  BOOK_NAME,
  bookText,
  chaptersOf,
  HADITH_TRANSLATION_KEY,
  hadithFavKey,
  isBook,
  parseHadithLangs,
  type Chapter,
  type DbBookId,
  type HadithLang,
} from '@/lib/hadith';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { LATIN } from '@/ui/dua';
import { ChapterNames, HadithLangChips, HadithRow } from '@/ui/hadith';
import { HadithCategoryCard, useHadithTracking } from '@/ui/HadithCategoryCard';
import { Screen } from '@/ui/Screen';

/**
 * A book: an-Nawawi's forty listed whole, a large book as its chapters.
 *
 * The large books run to thousands of hadith, so they open on their chapters
 * (from the bundled index — no waiting on the database here) and a chapter
 * opens its hadith.
 */
export default function HadithBookScreen() {
  const { book } = useLocalSearchParams<{ book: string }>();
  const tr = useT();
  if (!isBook(book)) return <Screen />;
  return (
    <Screen>
      <Stack.Screen options={{ title: tr(BOOK_NAME[book].key) }} />
      <Covering book={book} />
      {book === 'nawawi' ? <NawawiList /> : <Chapters book={book} />}
    </Screen>
  );
}

/** The categories that read in this book, so Continue is where the book is. */
function Covering({ book }: { book: string }) {
  const tracking = useHadithTracking().filter((h) => h.spans.some((s) => s.book === book));
  if (!tracking.length) return null;
  return (
    <View style={styles.covering}>
      {tracking.map((h) => (
        <HadithCategoryCard key={h.category.id} s={h} />
      ))}
    </View>
  );
}

function NawawiList() {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();
  const lang = useLang();
  const settings = useSettings();
  const langs = parseHadithLangs(settings.get(HADITH_TRANSLATION_KEY), lang);
  return (
    <>
      <View style={styles.chips}>
        <HadithLangChips langs={langs} book="nawawi" />
      </View>
      <View style={styles.list}>
        {bookText('nawawi').map((h) => (
          <HadithRow
            key={h.n}
            h={h}
            starred={settings.has(hadithFavKey({ book: 'nawawi', n: h.n }))}
            langs={langs}
            onPress={() =>
              router.push({ pathname: '/hadith/[book]/[n]', params: { book: 'nawawi', n: String(h.n) } })
            }
          />
        ))}
      </View>
      <Text style={[styles.source, { color: t.textDim }, dir]}>{tr('hadith.nawawiSource')}</Text>
    </>
  );
}

function Chapters({ book }: { book: DbBookId }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();
  const lang = useLang();
  const settings = useSettings();
  const langs = parseHadithLangs(settings.get(HADITH_TRANSLATION_KEY), lang);
  return (
    <>
      <View style={styles.chips}>
        <HadithLangChips langs={langs} book={book} />
      </View>
      <View style={styles.list}>
        {chaptersOf(book).map((c) => (
          <ChapterRow
            key={c.ch}
            c={c}
            langs={langs}
            onPress={() =>
              router.push({ pathname: '/hadith/[book]/chapter/[ch]', params: { book, ch: String(c.ch) } })
            }
          />
        ))}
      </View>
      <Text style={[styles.source, { color: t.textDim }, dir]}>{tr('hadith.booksSource')}</Text>
    </>
  );
}

/** A chapter: its number, its names in the translations switched on, its span. */
function ChapterRow({ c, langs, onPress }: { c: Chapter; langs: readonly HadithLang[]; onPress: () => void }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        panel(t),
        pressed && { opacity: 0.7 },
      ]}>
      <View style={[styles.badge, { borderColor: t.goldDeep }]}>
        {/* Groups the source left unfiled have no number of their own. */}
        <Text style={[styles.badgeText, { color: t.gold }]}>{c.ch > 0 || c.name ? c.ch : '·'}</Text>
      </View>
      <View style={styles.rowText}>
        {c.name ? (
          <ChapterNames c={c} langs={langs} color={t.text} lines={2} />
        ) : (
          <Text style={[styles.nameUi, { color: t.text }, dir]}>
            {tr('hadith.chapterSub', { first: c.first, last: c.last })}
          </Text>
        )}
        <Text style={[styles.sub, { color: t.textDim }, dir]}>
          {c.name
            ? `${tr('hadith.chapterSub', { first: c.first, last: c.last })} · ${c.total}`
            : String(c.total)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.textDim} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  covering: { gap: space.sm, paddingTop: space.md },
  list: { gap: space.sm, paddingTop: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.md },
  source: { fontSize: font.xs, marginTop: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  badge: {
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: LATIN, fontSize: font.sm, fontWeight: '700' },
  rowText: { flex: 1, gap: 2 },
  // English, named as such so an Urdu interface does not set it in nastaliq.
  nameUi: { fontSize: font.md },
  sub: { fontSize: font.xs },
});
