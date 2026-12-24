import { Ionicons } from '@expo/vector-icons';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { numAtOrd, useHadithRead } from '@/db/hadithBooks';
import { hadithCategoriesQuery, hadithReadsQuery, hadithSpansQuery } from '@/db/hadithTrack';
import type { HadithCategory, HadithSpan } from '@/db/schema';
import { BOOK_NAME, isBook, isDbBook } from '@/lib/hadith';
import { hadithKeeping, placeKey, progress, resumePoint, type Place, lastReadDates } from '@/lib/hadithTrack';
import { formatLastRead } from '@/lib/lastRead';
import { useToday } from '@/state/devClock';
import { useT, useTextDir, useWording } from '@/state/langPrefs';
import { font, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { IconButton, Name } from '@/ui/kit';

type ReadRow = { categoryId: number; book: string; ord: number; date: string };

/** One hadith category, everything its card shows, worked out once. */
export type HadithStanding = {
  category: HadithCategory;
  spans: HadithSpan[];
  done: number;
  total: number;
  /** Where Continue opens; null once every hadith is read. */
  next: Place | null;
  todayDone: number;
  behind: number;
  /** Each read hadith of the category, by `placeKey`, with the day it was read — for the board. */
  readOn: ReadonlyMap<string, string>;
};

/**
 * Every hadith category with its standing, live. Three queries for all of
 * them rather than three per card — see `allRangesQuery` for why.
 *
 * `useLiveQuery` hands back `[]` before its first run, never undefined (the
 * trap in the memory notes), so "no categories" and "not loaded yet" look the
 * same here. That is harmless for cards: nothing is drawn either way.
 */
export function useHadithTracking(): HadithStanding[] {
  const { data: cats } = useLiveQuery(hadithCategoriesQuery);
  const { data: spans } = useLiveQuery(hadithSpansQuery);
  const { data: reads } = useLiveQuery(hadithReadsQuery);
  // The hook, not a read of the clock: a card left open past midnight has to
  // start the new day's count, as Today's own cards do.
  const day = useToday();
  return useMemo(() => {
    return cats.map((category) => {
      const own = spans.filter((s) => s.categoryId === category.id);
      const mine = (reads as ReadRow[]).filter((r) => r.categoryId === category.id);
      const set = new Set(mine.map(placeKey));
      const { done, total } = progress(own, set);
      const bookmark =
        category.bookmarkBook != null && category.bookmarkOrd != null
          ? { book: category.bookmarkBook, ord: category.bookmarkOrd }
          : null;
      const keeping = hadithKeeping({
        dates: mine.map((r) => r.date),
        today: day,
        target: category.dailyGoal,
        from: category.dailyGoalFrom,
        remaining: total - done,
      });
      return {
        category,
        spans: own,
        done,
        total,
        next: resumePoint(own, set, bookmark),
        todayDone: mine.filter((r) => r.date === day).length,
        behind: keeping?.behind ?? 0,
        readOn: lastReadDates(mine),
      };
    });
  }, [cats, spans, reads, day]);
}

/** The number a place prints as: an-Nawawi's are their positions, the large books' are looked up. */
function usePrintedNumber(place: Place | null): string | null {
  const book = place?.book;
  const ord = place?.ord ?? 0;
  const { data } = useHadithRead(
    () => (isDbBook(book) ? numAtOrd(book, ord) : Promise.resolve(String(ord))),
    `${book}:${ord}`,
  );
  return place ? (data ?? null) : null;
}

/**
 * Opens the hadith at a place, by the number its book prints, as a tracked
 * reading: only hadith opened from tracking count (his ask, 2026-11-25) —
 * favourites, search, chapters and the du'a sources are just reading.
 */
export function useOpenPlace() {
  const router = useRouter();
  return async (place: Place) => {
    const n = isDbBook(place.book) ? await numAtOrd(place.book, place.ord) : String(place.ord);
    if (n != null) router.push({ pathname: '/hadith/[book]/[n]', params: { book: place.book, n, track: '1' } });
  };
}

/**
 * A hadith category, styled as Today's Qur'an cards are: a rule down the side,
 * the name and a target pill on top, where Continue goes, and how far through.
 * The rule is the leaf green, not a colour of its own — a hadith category has
 * no colour, and green is what is the user's (the visual identity rule).
 */
export function HadithCategoryCard({
  s,
  board = false,
}: {
  s: HadithStanding;
  /**
   * The grid icon to the board. Off by default since 2026-11-23: the user found
   * it a duplicate of the board on Tracking, so Today no longer shows it.
   */
  board?: boolean;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const wording = useWording();
  const router = useRouter();
  const open = useOpenPlace();
  const { category, next, done, total, todayDone, behind } = s;
  const num = usePrintedNumber(next);
  const finished = total > 0 && next === null;
  const goal = finished ? 0 : category.dailyGoal;
  const met = goal > 0 && todayDone >= goal;
  const when = formatLastRead(category.lastReadAt, wording);
  const bookName = next && isBook(next.book) ? tr(BOOK_NAME[next.book].key) : '';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('htrack.readA11y', { name: category.name })}
      disabled={!next}
      onPress={() => next && void open(next)}
      style={({ pressed }) => [
        styles.card,
        t.dark
          ? { ...panel(t), boxShadow: t.shadow }
          : {
              backgroundColor: t.surface,
              borderColor: t.line,
              boxShadow: t.shadow,
              experimental_backgroundImage: `linear-gradient(135deg, ${t.leaf}29 0%, ${t.surface} 60%)`,
            },
        pressed && styles.pressed,
      ]}>
      <View style={[styles.rule, { backgroundColor: t.leaf }]} />
      <View style={styles.body}>
        <View style={styles.top}>
          <Ionicons name="book-outline" size={18} color={t.leaf} />
          <View style={styles.flex}>
            <Name tone={t.textDim}>{category.name}</Name>
          </View>
          {goal > 0 || todayDone > 0 ? (
            <View style={[styles.pill, met ? { backgroundColor: t.leaf, borderColor: t.leaf } : { borderColor: `${t.leaf}99` }]}>
              <Text style={[styles.pillText, { color: met ? t.onLeaf : t.text }]}>
                {goal > 0 ? tr('htrack.pill', { done: todayDone, goal }) : tr('htrack.donePill', { count: todayDone })}
              </Text>
            </View>
          ) : null}
          {board ? (
            <IconButton
              icon="grid-outline"
              label={tr('htrack.board')}
              onPress={() => router.push({ pathname: '/hadith/board/[id]', params: { id: String(category.id) } })}
            />
          ) : null}
          <IconButton
            icon="create-outline"
            label={tr('htrack.edit')}
            onPress={() => router.push({ pathname: '/hadith/category/[id]', params: { id: String(category.id) } })}
          />
        </View>

        {finished ? (
          <Text style={[styles.where, { color: t.leaf }, dir]}>{tr('htrack.finished')}</Text>
        ) : next ? (
          <Text style={[styles.where, { color: t.text }, dir]}>
            {tr('htrack.continueAt', { book: bookName, n: num ?? '…' })}
          </Text>
        ) : (
          <Text style={[styles.meta, { color: t.textDim }, dir]}>{tr('htrack.noSpans')}</Text>
        )}

        <Text style={[styles.meta, { color: t.textDim }, dir]}>
          {tr('htrack.progress', { done, total })}
          {behind > 0 ? ` · ${tr('htrack.behind', { count: behind })}` : ''}
          {when ? ` · ${when}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.xl,
    paddingRight: space.sm,
    overflow: 'hidden',
  },
  rule: { width: 4, alignSelf: 'stretch' },
  body: { flex: 1, paddingVertical: space.md, gap: space.xs },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  where: { fontSize: font.lg, fontWeight: '700' },
  meta: { fontSize: font.sm, fontVariant: ['tabular-nums'] },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  pillText: { fontSize: font.xs, fontWeight: '700', fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.6 },
});
