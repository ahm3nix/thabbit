import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { setHadithFavourite } from '@/db/favourites';
import { hadithByNum, useHadithRead } from '@/db/hadithBooks';
import { useSettings } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import {
  bookText,
  chaptersOf,
  HADITH_TRANSLATION_KEY,
  hadithFavKey,
  isDbBook,
  parseHadithLangs,
  type DbBookId,
  type HadithLang,
  type HadithRef,
} from '@/lib/hadith';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { BookHadithText, ChapterNames, HadithLangChips, HadithText, HadithWaiting, OwnTranslationNote } from '@/ui/hadith';
import { Button, Card, IconButton } from '@/ui/kit';
import { FavouriteFolders } from '@/ui/FavouriteRow';
import { HadithCounter } from '@/ui/HadithCounter';
import { HadithFolderSheet } from '@/ui/HadithFolderSheet';
import { Screen } from '@/ui/Screen';
import { useFavHadithNeighbours, type FavNeighbours } from '@/ui/useFavHadithNeighbours';

/**
 * One hadith: the Arabic, the translations switched on, the star, and the
 * hadith either side.
 *
 * The English and Urdu are chips, either or both or neither — the Arabic is
 * always shown. The choice is one for every hadith, remembered.
 */
export default function HadithDetailScreen() {
  // `fav`: opened from Favourites, under that category chip — Prev and Next then
  // go through the starred hadith instead of the book (his ask, 2026-11-24).
  // `track`: opened from tracking (Today's card or the board). Only then does
  // reading it count — favourites, search and chapters do not (his ask,
  // 2026-11-25). setParams keeps it, so Prev/Next from there still count.
  const params = useLocalSearchParams<{ book: string; n: string; ref?: string; fav?: string; track?: string }>();
  const track = params.track === '1';
  if (isDbBook(params.book))
    return <BookHadithDetail book={params.book} num={params.n} cited={params.ref} fav={params.fav} track={track} />;
  if (params.book === 'nawawi') return <NawawiDetail n={params.n} fav={params.fav} track={track} />;
  return <Screen />;
}

/** The translation chips and the star — the same row on every hadith — and, once starred, its categories. */
function ChipsAndStar({ langs, fav }: { langs: HadithLang[]; fav: HadithRef }) {
  const t = useTheme();
  const tr = useT();
  const settings = useSettings();
  const starred = settings.has(hadithFavKey(fav));
  // Starring asks which category first (his ask, 2026-11-22); unstarring is one tap.
  const [asking, setAsking] = useState(false);
  return (
    <>
      <View style={styles.chips}>
        <HadithLangChips langs={langs} book={fav.book} />
        <View style={styles.flex} />
        <IconButton
          icon={starred ? 'star' : 'star-outline'}
          color={t.gold}
          label={tr(starred ? 'fav.remove' : 'fav.add')}
          onPress={() => {
            void hapticSelect();
            void setHadithFavourite(fav, !starred).then(() => {
              if (!starred) setAsking(true);
            });
          }}
        />
      </View>
      <HadithFolderSheet hadith={asking ? fav : null} onClose={() => setAsking(false)} />
      {/* Once starred, its categories: the hadith's own, not the ayahs'. */}
      <FavouriteFolders starKey={hadithFavKey(fav)} kind="hadith" />
    </>
  );
}

/**
 * A hadith of one of the large books. Read from the database, so it arrives a
 * moment after the screen — the first time ever, after the books are unpacked.
 */
function BookHadithDetail({
  book,
  num,
  cited,
  fav,
  track,
}: {
  book: DbBookId;
  num: string;
  fav?: string;
  track: boolean;
  /**
   * The number a source line printed, when it opened this one (ruqyah,
   * 2026-10-24). Muslim is cited by numbers this edition files differently —
   * "Muslim 2186" is 5700 here — so the number tapped is said on the page.
   */
  cited?: string;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const settings = useSettings();
  const langs = parseHadithLangs(settings.get(HADITH_TRANSLATION_KEY), lang);
  const { data, error, retry } = useHadithRead(() => hadithByNum(book, num), `${book}:${num}`);
  // Only on the hadith it was opened at, not after stepping to its neighbours.
  const openedAt = useRef(num).current;
  const favNav = useFavHadithNeighbours(fav, { book, n: Number(num) });

  if (!data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: tr('hadith.number', { n: num }) }} />
        <HadithWaiting error={error || data === null} retry={retry} />
      </Screen>
    );
  }
  const { h, prev, next } = data;
  const chapter = chaptersOf(book).find((c) => c.ch === h.ch);

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('hadith.number', { n: h.num }) }} />
      <View style={styles.top}>
        <ChipsAndStar langs={langs} fav={{ book, n: Number(h.num) }} />
        {cited && cited !== h.num && h.num === openedAt ? (
          <Text style={[styles.cited, { color: t.gold }, dir]}>
            {tr('hadith.citedAs', { book: tr(`hadith.${book}`), n: cited, num: h.num })}
          </Text>
        ) : null}
        <Card>
          {chapter?.name ? <ChapterNames c={chapter} langs={langs} color={t.gold} /> : null}
          <BookHadithText h={h} langs={langs} />
        </Card>
        <OwnTranslationNote langs={langs} book={book} num={h.num} />
        {track ? <HadithCounter place={{ book, ord: h.ord }} textLength={h.ar.length} /> : null}
      </View>

      <HadithNav
        fromFav={fav !== undefined}
        fav={favNav}
        prev={prev === null ? null : () => router.setParams({ n: prev })}
        next={next === null ? null : () => router.setParams({ n: next })}
      />

      <Text style={[styles.source, { color: t.textDim }, dir]}>{tr(IS_PUBLIC_EDITION ? 'hadith.booksSourcePublic' : 'hadith.booksSource')}</Text>
    </Screen>
  );
}

function NawawiDetail({ n, fav, track }: { n: string; fav?: string; track: boolean }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const settings = useSettings();
  const book = 'nawawi' as const;
  const all = bookText(book);
  const i = Math.max(0, all.findIndex((h) => h.n === Number(n)));
  const h = all[i];
  const ref = { book, n: h.n };
  const langs = parseHadithLangs(settings.get(HADITH_TRANSLATION_KEY), lang);
  const title = lang === 'ur' ? h.title.ur : lang === 'en' ? h.title.en : null;
  const favNav = useFavHadithNeighbours(fav, ref);

  const go = (by: 1 | -1) => {
    const next = all[i + by];
    if (next) router.setParams({ n: String(next.n) });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('hadith.number', { n: h.n }) }} />
      <View style={styles.top}>
        <ChipsAndStar langs={langs} fav={ref} />
        <Card>
          {title ? (
            <Text
              style={[
                lang === 'ur' ? styles.titleUr : styles.titleEn,
                { color: t.gold },
                dir,
              ]}>
              {title}
            </Text>
          ) : null}
          <HadithText h={h} langs={langs} />
        </Card>
        <OwnTranslationNote langs={langs} book={book} num={String(h.n)} />
        {track ? <HadithCounter place={{ book, ord: h.n }} textLength={h.ar.length} /> : null}
      </View>

      <HadithNav
        fromFav={fav !== undefined}
        fav={favNav}
        prev={i === 0 ? null : () => go(-1)}
        next={i === all.length - 1 ? null : () => go(1)}
      />

      <Text style={[styles.source, { color: t.textDim }, dir]}>{tr(IS_PUBLIC_EDITION ? 'hadith.nawawiSourcePublic' : 'hadith.nawawiSource')}</Text>
    </Screen>
  );
}

/**
 * Prev and Next under a hadith: through the book, or — opened from Favourites —
 * through the starred hadith, which may be in another book (`fav`; undefined
 * there means still reading the chapters, and both wait).
 */
function HadithNav({
  prev,
  next,
  fromFav,
  fav,
}: {
  fromFav: boolean;
  prev: (() => void) | null;
  next: (() => void) | null;
  fav?: FavNeighbours;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();
  const goFav = (r: HadithRef | null | undefined) => (r ? () => router.setParams({ book: r.book, n: String(r.n) }) : null);
  const onPrev = fromFav ? goFav(fav?.prev) : prev;
  const onNext = fromFav ? goFav(fav?.next) : next;
  return (
    <>
      {fav && fav.place !== null ? (
        <Text style={[styles.favPlace, { color: t.gold }, dir]}>{tr('favHadith.place', { n: fav.place, total: fav.total })}</Text>
      ) : null}
      <View style={styles.nav}>
        <View style={styles.flex}>
          <Button label={`‹ ${tr('hadith.prev')}`} variant="ghost" disabled={!onPrev} onPress={() => onPrev?.()} />
        </View>
        <View style={styles.flex}>
          <Button label={`${tr('hadith.next')} ›`} variant="ghost" disabled={!onNext} onPress={() => onNext?.()} />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: space.md, gap: space.md },
  chips: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  titleEn: { fontSize: font.md, fontWeight: '700' },
  titleUr: { ...urduText(17) },
  nav: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
  source: { fontSize: font.xs, marginTop: space.lg },
  cited: { fontSize: font.sm, fontWeight: '600' },
  favPlace: { fontSize: font.sm, fontWeight: '600', textAlign: 'center', marginTop: space.lg },
});
