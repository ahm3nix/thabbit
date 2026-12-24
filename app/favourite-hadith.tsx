import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { hadithMany, useHadithRead } from '@/db/hadithBooks';
import { useSettings } from '@/db/settings';
import { HADITH_FOLDERS_KEY, parseFolderIds, parseFolders } from '@/lib/favourites';
import { hapticSelect } from '@/lib/haptics';
import {
  BOOK_NAME,
  bookText,
  chaptersOf,
  chapterTitle,
  favouriteLangs,
  HADITH_TRANSLATION_KEY,
  hadithFavKey,
  isDbBook,
  parseHadithLangs,
  starredHadith,
  type BookId,
  type DbBookId,
  type HadithRef,
} from '@/lib/hadith';
import { groupFavHadith } from '@/lib/hadithFavGroups';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { BookHadithRow, HadithRow, HadithWaiting } from '@/ui/hadith';
import { HadithFolderSheet } from '@/ui/HadithFolderSheet';
import { FolderBar, inFilter, liveFilter, type FolderFilter } from '@/ui/FolderBar';
import { Empty } from '@/ui/kit';
import { Screen } from '@/ui/Screen';
import { favParam } from '@/ui/useFavHadithNeighbours';

/**
 * Starred hadith, sorted book → chapter → hadith (his ask of 2026-11-22: a
 * hundred stars in one flat list could not be found again), each opening
 * where it was starred. The category chips filter first; the grouping holds
 * under every filter. Holding a row moves it to a category.
 *
 * an-Nawawi's are in the bundle and show at once; the large books' are read
 * from their database — and only if one is starred, so a list of Nawawi stars
 * never waits on unpacking 110MB it does not need. The chapter comes from that
 * read too, so nothing about a star had to change: old stars, and stars
 * brought back by a restore, sort themselves.
 */
export default function FavouriteHadithScreen() {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();
  const settings = useSettings();
  const lang = useLang();
  // Openings in the languages the hadith chips are set to, as in a chapter.
  const langs = parseHadithLangs(settings.get(HADITH_TRANSLATION_KEY), lang);
  const [filter, setFilter] = useState<FolderFilter>('all');
  const [moving, setMoving] = useState<HadithRef | null>(null);
  // Opened books and chapters, as `book` and `book_ch`. Everything starts
  // folded (his ask, 2026-11-23): a long list opened in full was confusing, so
  // the first view is just the books, and a tap opens a book to its chapters.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const folders = parseFolders(settings.get(HADITH_FOLDERS_KEY));
  const active = liveFilter(filter, folders);
  const all = starredHadith(settings).map((ref) => ({
    ...ref,
    folders: parseFolderIds(settings.get(hadithFavKey(ref)) ?? ''),
  }));
  const hasUnsorted = all.some((f) => f.folders.length === 0);
  const starred = all.filter((f) => inFilter(active, f.folders));
  const dbRefs = starred
    .filter((r): r is typeof r & { book: DbBookId } => isDbBook(r.book))
    .map((r) => ({ book: r.book, num: String(r.n) }));
  const key = dbRefs.map((r) => `${r.book}_${r.num}`).join(',');
  const { data, error, retry } = useHadithRead(() => hadithMany(dbRefs), key);
  const found = new Map((data ?? []).map((h) => [`${h.book}_${h.num}`, h]));
  const groups = groupFavHadith(starred, (r) => (r.book === 'nawawi' ? null : found.get(`${r.book}_${String(r.n)}`)?.ch));

  const toggle = (id: string) => {
    hapticSelect();
    setOpened((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const chapterLabel = (book: BookId, ch: number) => {
    if (!isDbBook(book)) return String(ch);
    const c = chaptersOf(book).find((x) => x.ch === ch);
    const name = c ? chapterTitle(c, lang) : '';
    return name ? `${ch}. ${name}` : String(ch);
  };

  if (!all.length) {
    return (
      <Screen>
        <Empty>{tr('favHadith.none')}</Empty>
      </Screen>
    );
  }

  return (
    <Screen>
      <FolderBar
        kind="hadith"
        folders={folders}
        active={active}
        onFilter={setFilter}
        hasUnsorted={hasUnsorted}
        deleteHint={tr('favHadith.deleteHint')}
      />
      <Text style={[styles.hint, { color: t.textDim }, dir]}>{tr('favHadith.holdHint')}</Text>
      {!starred.length ? <Empty>{tr('fav.noneIn')}</Empty> : null}
      <View style={styles.list}>
        {groups.map(({ book, count, chapters }) => {
          const bookOpen = opened.has(book);
          return (
            <View key={book} style={styles.book}>
              <Header
                label={tr(BOOK_NAME[book].key)}
                count={count}
                open={bookOpen}
                big
                onPress={() => toggle(book)}
              />
              {bookOpen
                ? chapters.map(({ ch, items }) => {
                    const id = `${book}_${ch}`;
                    const chOpen = ch === null || opened.has(id);
                    return (
                      <View key={id} style={styles.chapter}>
                        {ch !== null ? (
                          <Header label={chapterLabel(book, ch)} count={items.length} open={chOpen} onPress={() => toggle(id)} />
                        ) : null}
                        {chOpen
                          ? items.map(({ n, folders: inFolders }) => {
                              const open = () =>
                                router.push({ pathname: '/hadith/[book]/[n]', params: { book, n: String(n), fav: favParam(active) } });
                              const move = () => {
                                hapticSelect();
                                setMoving({ book, n });
                              };
                              // The book and chapter are the headings now; the row names only its categories.
                              const sub = folders.filter((f) => inFolders.includes(f.id)).map((f) => f.name).join('  ·  ');
                              if (book === 'nawawi') {
                                const h = bookText('nawawi').find((x) => x.n === n);
                                return h ? (
                                  <HadithRow
                                    key={`${book}-${n}`}
                                    h={h}
                                    starred
                                    langs={favouriteLangs(lang, langs)}
                                    sub={sub || undefined}
                                    onPress={open}
                                    onLongPress={move}
                                  />
                                ) : null;
                              }
                              const h = found.get(`${book}_${String(n)}`);
                              return h ? (
                                <BookHadithRow
                                  key={`${book}-${n}`}
                                  h={h}
                                  starred
                                  favourite
                                  langs={langs}
                                  sub={sub || undefined}
                                  onPress={open}
                                  onLongPress={move}
                                />
                              ) : null;
                            })
                          : null}
                      </View>
                    );
                  })
                : null}
            </View>
          );
        })}
      </View>
      {dbRefs.length && !data ? <HadithWaiting error={error} retry={retry} /> : null}
      <HadithFolderSheet hadith={moving} onClose={() => setMoving(null)} />
    </Screen>
  );
}

/** A book's or a chapter's heading: tap to fold it. */
function Header({
  label,
  count,
  open,
  big = false,
  onPress,
}: {
  label: string;
  count: number;
  open: boolean;
  big?: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      style={({ pressed }) => [styles.header, pressed && { opacity: 0.7 }]}>
      <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={big ? 18 : 16} color={big ? t.gold : t.textDim} />
      <Text
        numberOfLines={2}
        style={[big ? styles.bookTitle : styles.chapterTitle, { color: big ? t.gold : t.text }, dir, styles.flex]}>
        {label}
      </Text>
      <Text style={[styles.count, { color: t.textDim }]}>{count}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md, paddingTop: space.sm },
  book: { gap: space.sm },
  chapter: { gap: space.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
  bookTitle: { fontSize: font.lg, fontWeight: '700' },
  chapterTitle: { fontSize: font.md, fontWeight: '600' },
  count: { fontSize: font.sm },
  hint: { fontSize: font.sm, paddingTop: space.sm },
  flex: { flex: 1 },
});
