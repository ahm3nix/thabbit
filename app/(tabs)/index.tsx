import { Ionicons } from '@expo/vector-icons';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Redirect, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';

import { Text } from '@/ui/AppText';
import { coveredPagesQuery } from '@/db/bookmark';
import { useSettings } from '@/db/settings';
import {
  activeCategoriesQuery,
  allRangesQuery,
  categoriesForVisionQuery,
  rangesByCategory,
  startNextRound,
} from '@/db/categories';
import { creditsQuery } from '@/db/credit';
import { todayByCategoryQuery } from '@/db/reviews';
import { type Category } from '@/db/schema';
import { useOnboarded } from '@/db/useDatabase';
import { inSpans, resumePoint, spansProgress, type RangeProgress, type ResumePoint } from '@/lib/bookmark';
import { linesOf, pagesAndLines } from '@/lib/credit';
import { addDays, parseDay } from '@/lib/dates';
import { hapticSaved } from '@/lib/haptics';
import { formatHijri, formatHijriAr, HIJRI_OFFSET_KEY, hijriOf, parseHijriOffset } from '@/lib/hijri';
import { localeTag } from '@/lib/i18n';
import { byRecency, formatLastRead } from '@/lib/lastRead';
import { ayahLabel, ayahLabelAr } from '@/lib/mushafNav';
import { spansOf } from '@/lib/range';
import { needsRevising, type ScheduleRow } from '@/lib/strength';
import { pageStateForVisionQuery } from '@/db/schedule';
import { LINES_PER_PAGE } from '@/lib/target';
import { isOnDay, nextOnDay, parseDays } from '@/lib/weekdays';
import { useToday } from '@/state/devClock';
import { useFeature } from '@/state/featurePrefs';
import { useGenderAnswer } from '@/state/genderPrefs';
import { useLang, useT, useTextDir, useWording } from '@/state/langPrefs';
import { useVisionPrefs, VISION_LABEL } from '@/state/visionPrefs';
import { display, font, panel, radius, space, useTheme } from '@/theme';
import { type IconName } from '@/ui/categoryOptions';
import { DuaCard } from '@/ui/DuaCard';
import { GenderQuestion } from '@/ui/GenderPicker';
import { HeroSky } from '@/ui/HeroSky';
import { NextPrayerChip, PrayerCard } from '@/ui/PrayerCard';
import { QiblaCard } from '@/ui/QiblaCard';
import { ProgressRing } from '@/ui/ProgressRing';
import { HadithCategoryCard, useHadithTracking } from '@/ui/HadithCategoryCard';
import { Arabic, Button, Card, Empty, Name, nameStyle, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';
import { VisionSwitch } from '@/ui/VisionSwitch';

/**
 * Today.
 *
 * Two main categories on top — Seeing and Memory — and under whichever is
 * selected, that side's own categories. Each card says where you got to and
 * when. Tap it to open the mushaf there and start reading; reading is what
 * records itself, so the card is a door rather than a form.
 */
/** A target in pages, as a figure: whole pages bare, halves with one decimal. */
function formatGoal(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export default function TodayScreen() {
  // The page's scroll, for the header's depth: the sky sinks as you scroll.
  const scrollY = useSharedValue(0);
  // Resolved during boot, so this decides once rather than redirecting twice.
  const onboarded = useOnboarded();
  const t = useTheme();
  const genderAnswer = useGenderAnswer();
  const tr = useT();
  const lang = useLang();
  const router = useRouter();
  const hadith = useHadithTracking();
  const today = useToday();
  const hijriOffset = parseHijriOffset(useSettings().get(HIJRI_OFFSET_KEY));
  const { vision, setVision } = useVisionPrefs();

  const { data: categories } = useLiveQuery(
    useMemo(() => categoriesForVisionQuery(vision), [vision]),
    [vision],
  );
  // Both sides, for the day's summary — see the note on `readToday` below.
  const { data: allCategories } = useLiveQuery(activeCategoriesQuery);
  const { data: todayCounts } = useLiveQuery(
    useMemo(() => todayByCategoryQuery(today), [today]),
    [today],
  );

  /**
   * How far through its range each category is — the same arithmetic Tracking
   * runs, brought here for one reason.
   *
   * Finishing a range is a moment, and Today was the one screen that could not
   * see it. Tracking would say "Finished" and offer the next round while this
   * screen carried on showing the last ayah of the range as though there were
   * more of it to come — so the card sent you back to the end of something you
   * had completed, and the way out was on a screen you had no reason to open.
   *
   * Two whole-table queries rather than a pair per card: `useLiveQuery`
   * subscribes per query, and eight categories would otherwise hold sixteen
   * subscriptions that all fire on the same write.
   *
   * **The resume page comes out of the same arithmetic**, because the card and
   * the reader must not disagree about where reading carries on. The card used
   * to print the bookmark — the last page *finished* — under an ayah that said
   * the same thing twice, so someone who had read page 1 was told "page 1" and
   * then found the mushaf open at page 2. One of those two numbers is what the
   * user is about to do next, and it is not the bookmark.
   */
  /**
   * Pages part-read — lines revealed, or a day's share under a lines target.
   *
   * Nothing else on this screen can show them: a page being worked a few lines
   * at a time has no review row until the day it is finished. See
   * `src/lib/credit.ts`.
   */
  const { data: creditRows } = useLiveQuery(creditsQuery);
  const { data: rangeRows, updatedAt: rangesLoadedAt } = useLiveQuery(allRangesQuery);
  const { data: coveredRows, updatedAt: coveredLoadedAt } = useLiveQuery(coveredPagesQuery);

  const progressBy = useMemo(() => {
    // Both `[]` and "not loaded yet" arrive as an empty array, and here they
    // mean opposite things — see the note on `useLiveQuery` in Tracking. A
    // half-loaded pair cannot produce a false "Finished" (a missing range reads
    // as the whole mushaf, missing pages read as none read), but it can produce
    // a card that flickers, so nothing is claimed until both have run.
    if (rangesLoadedAt === undefined || coveredLoadedAt === undefined) return null;

    const byCategory = new Map<number, { page: number; latestId: number }[]>();
    for (const row of coveredRows ?? []) {
      if (row.categoryId === null) continue;
      const list = byCategory.get(row.categoryId);
      if (list) list.push(row);
      else byCategory.set(row.categoryId, [row]);
    }

    const ranges = rangesByCategory(rangeRows);
    const map = new Map<
      number,
      {
        progress: RangeProgress;
        resume: ResumePoint;
        part: { page: number; earned: number } | null;
        linesToday: number;
      }
    >();
    for (const c of allCategories ?? []) {
      const spans = spansOf(ranges.get(c.id) ?? []);
      // This round only. See `coveredPagesQuery` for why the id decides it.
      const pages = (byCategory.get(c.id) ?? [])
        .filter((r) => r.latestId > c.roundFrom)
        .map((r) => r.page);
      const covered = new Set(pages);
      const resume = resumePoint(c, spans, covered);
      /*
       * Lines read, only where they count: inside the range, on a page not yet
       * logged whole — Tracking's rule, so the two screens agree. The card's
       * line is the page it opens, never some other page part-read: the card
       * said "continue from page 370" over "page 50 · 14 of 15 lines".
       */
      let part: { page: number; earned: number } | null = null;
      let linesToday = 0;
      for (const row of creditRows ?? []) {
        if (row.categoryId !== c.id || covered.has(row.page) || !inSpans(spans, row.page)) continue;
        if (row.page === resume.page) part = { page: row.page, earned: row.earned };
        if (row.day === today) linesToday += row.dayLines;
      }
      map.set(c.id, {
        progress: spansProgress(spans, pages),
        // The same question the reader asks on the way in, asked here so the
        // card can name the page the tap will actually open. See `resumePoint`.
        resume,
        part,
        linesToday,
      });
    }
    return map;
  }, [rangeRows, rangesLoadedAt, coveredRows, coveredLoadedAt, allCategories, creditRows, today]);

  /**
   * Pages on this side that have gone quiet — the answer to the question Today
   * could not answer.
   *
   * "Worth going back to" has lived on Tracking since it was built, which is two
   * taps away and behind a category chip. Today is the screen people actually
   * open, and *what should I revise* is a Today question. This is the same
   * arithmetic, run over every category on this side at once rather than one at
   * a time, and it is a door: tapping it goes to Tracking, where the full list
   * and the wall are.
   *
   * Only pages the side actually tracks. A category with no ranges covers the
   * whole mushaf, which `spansOf` already says, so the union is the honest scope
   * even when it is everything.
   */
  const strengthOn = useFeature('strength');
  const duaOn = useFeature('dua');
  const prayerOn = useFeature('prayer');
  const { data: scheduleRows } = useLiveQuery(
    useMemo(() => pageStateForVisionQuery(vision), [vision]),
    [vision],
  );
  const due = useMemo(() => {
    if (!strengthOn || !categories?.length) return [];
    const ranges = rangesByCategory(rangeRows);
    const spans = (categories ?? []).flatMap((c) => spansOf(ranges.get(c.id) ?? []));
    const covered = (page: number) => spans.some((sp) => page >= sp.from && page <= sp.to);
    return needsRevising({
      rows: (scheduleRows ?? []) as ScheduleRow[],
      today,
      inRange: covered,
      // Three, not twelve. This is a nudge on the way past, not the list — the
      // list is one tap away and knows which category each page belongs to.
      limit: 3,
    });
  }, [strengthOn, categories, rangeRows, scheduleRows, today]);

  const loggedBy = useMemo(
    () => new Map((todayCounts ?? []).map((r) => [r.categoryId, r.pages])),
    [todayCounts],
  );
  /** When each category was last logged today, for ordering the day's work. */
  const lastAtBy = useMemo(
    () => new Map((todayCounts ?? []).map((r) => [r.categoryId, r.lastAt])),
    [todayCounts],
  );

  // Only this side's work — the two are counted apart everywhere else, so a
  // shared total here would be the one place they blur together.
  const totalToday = useMemo(
    () => (categories ?? []).reduce((sum, c) => sum + (loggedBy.get(c.id) ?? 0), 0),
    [categories, loggedBy],
  );
  /** Lines read today on this side, on pages not logged whole. In pages. */
  const linesToday = useMemo(
    () => (categories ?? []).reduce((sum, c) => sum + (progressBy?.get(c.id)?.linesToday ?? 0), 0),
    [categories, progressBy],
  );

  /**
   * What was read today on this side, by category, in reading order.
   *
   * It covered both sides until 2026-10-03, when it moved into the ring's card:
   * a list counting both sides beside a ring counting one would show two
   * totals that disagree, which is the double counting this card replaced.
   */
  const readToday = useMemo(
    () =>
      byRecency(
        (categories ?? [])
          .map((c) => ({
            category: c,
            pages: loggedBy.get(c.id) ?? 0,
            lines: progressBy?.get(c.id)?.linesToday ?? 0,
            // A day of lines only has no review to take a time from; the
            // category's own last reading stands in.
            lastAt: lastAtBy.get(c.id) ?? c.lastReadAt ?? null,
          }))
          .filter((r) => r.pages > 0 || r.lines > 0),
        // Reading order, not size order. This is a log of the day, and the last
        // thing you read is the thing you are most likely looking for.
        (r) => r.lastAt,
      ),
    [categories, loggedBy, lastAtBy, progressBy],
  );
  /** "15 pages 5 lines", dropping a zero part — Tracking's way of saying it. */
  const amountText = (amount: number) => {
    const { pages, lines } = pagesAndLines(amount);
    return [
      pages > 0 ? tr('common.pages', { count: pages }) : '',
      lines > 0 ? tr('common.lines', { count: lines }) : '',
    ]
      .filter(Boolean)
      .join(' ');
  };

  /**
   * The cards, most recently read first.
   *
   * Sorted here rather than in the query: `categoriesForVisionQuery` has other
   * callers, and none of them asked for their order to change.
   */
  const cards = useMemo(
    () => byRecency(categories ?? [], (c) => c.lastReadAt),
    [categories],
  );
  /**
   * Pages a day the categories on this side mean to keep to, together — less
   * any read only on other weekdays, which ask nothing of today.
   */
  const dayTarget = useMemo(
    () =>
      (categories ?? [])
        .filter((c) => isOnDay(parseDays(c.days), today))
        .reduce((sum, c) => sum + Math.max(0, c.dailyGoal), 0),
    [categories, today],
  );

  if (!onboarded) return <Redirect href="/onboarding" />;

  const hijri = hijriOf(today, hijriOffset);
  // The Gregorian line is the one thing on this header that the platform can
  // localise better than a catalogue can: month and weekday names in every
  // language, already declined. Given the locale explicitly so it follows the
  // app's language rather than the phone's, which are not always the same.
  const weekday = parseDay(today).toLocaleDateString(localeTag(lang), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <Screen scrollY={scrollY}>
      {/* The date under the mihrab, in the sky the redesign is built round. */}
      <HeroSky scrollY={scrollY}>
        {/* Tapped to match the local moon sighting — see `app/hijri.tsx`. */}
        <Pressable
          accessibilityRole="button"
          accessibilityHint={tr('hijri.a11y')}
          onPress={() => router.push('/hijri')}
          style={({ pressed }) => [styles.hijriTap, pressed && { opacity: 0.6 }]}>
          <Arabic size={26} color={t.sky.gold}>
            {formatHijriAr(hijri)}
          </Arabic>
          <Text style={[styles.hijri, { color: t.sky.text }]}>{formatHijri(hijri)}</Text>
        </Pressable>
        <Text style={[styles.gregorian, { color: t.sky.textDim }]}>{weekday}</Text>
        {prayerOn ? <NextPrayerChip /> : null}
      </HeroSky>

      {/* Asked once on an install from before the question existed; gone once answered. */}
      {genderAnswer === null ? (
        <Card>
          <GenderQuestion />
        </Card>
      ) : null}

      <View style={styles.switch}>
        <VisionSwitch value={vision} onChange={setVision} />
      </View>

      {/*
        The day, in one card: a ring filling toward this side's targets, and
        beside it what was read and under which category. A tap opens Tracking.

        These were two cards — the ring, then a "41 pages 3 lines today" card
        under it saying the same total again — until 2026-10-03, when the
        duplicates on this screen were reported as "double tracking". The list
        now follows the switch above it, like the ring, so the two halves of
        the card always count the same reading.
      */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('today.readTodayA11y', { count: totalToday })}
        onPress={() => router.push('/tracking')}
        style={({ pressed }) => [pressed && styles.pressed]}>
        <Card style={styles.day}>
          <ProgressRing size={112} stroke={10} progress={dayTarget > 0 ? (totalToday + linesToday / LINES_PER_PAGE) / dayTarget : 0} color={t.leaf}>
            <Text style={[styles.dayFigure, { color: t.text }]}>{totalToday}</Text>
            <Text style={[styles.dayCaption, { color: t.textDim }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {dayTarget > 0 ? tr('today.ofTarget', { count: formatGoal(dayTarget) }) : tr('today.pagesToday')}
            </Text>
          </ProgressRing>
          <View style={styles.dayTiles}>
            <View style={styles.readTodayHead}>
              <Text style={[styles.readTodayTotal, { color: t.text }]}>
                {linesToday > 0
                  ? tr('today.readTodayAmount', { amount: amountText(totalToday + linesToday) })
                  : tr('today.readToday', { count: totalToday })}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={t.textDim} />
            </View>
            {readToday.map(({ category, pages, lines }) => (
              <View key={category.id} style={styles.readTodayItem}>
                <View style={[styles.readTodayDot, { backgroundColor: category.color }]} />
                <Text style={[styles.readTodayName, { color: t.textDim }]} numberOfLines={1}>
                  <Text style={nameStyle(category.name, font.sm)}>{category.name}</Text>{' '}
                  {lines > 0 ? amountText(pages + lines) : pages}
                </Text>
              </View>
            ))}
          </View>
        </Card>
      </Pressable>

      {/*
        What has gone quiet, if anything has.

        Below the day's reading and above the categories, which is the order the
        questions come in: what have I done, what is slipping, what shall I open.
        Absent entirely when nothing is due — an empty "nothing to revise" card
        every morning is a card people stop reading.
      */}
      {due.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('today.dueA11y', { count: due.length })}
          onPress={() => router.push('/tracking')}
          style={({ pressed }) => [
            styles.due,
            { borderColor: t.gold, backgroundColor: t.surfaceAlt },
            t.dark && panel(t),
            pressed && styles.pressed,
          ]}>
          <View style={styles.readTodayHead}>
            <Text style={[styles.dueTitle, { color: t.gold }]}>
              {tr('strength.needsRevising')}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={t.textDim} />
          </View>
          <Text style={[styles.dueBody, { color: t.textDim }]} numberOfLines={2}>
            {due.map((p) => tr('common.page', { page: p.page })).join(' · ')}
          </Text>
        </Pressable>
      ) : null}

      <SectionHeader>{tr(VISION_LABEL[vision])}</SectionHeader>

      {cards.length ? (
        <View style={styles.cards}>
          {cards.map((c) => (
            <CategoryCard
              key={c.id}
              category={c}
              pagesToday={loggedBy.get(c.id) ?? 0}
              linesToday={progressBy?.get(c.id)?.linesToday ?? 0}
              part={progressBy?.get(c.id)?.part ?? null}
              standing={progressBy?.get(c.id) ?? null}
              today={today}
              onRead={() => router.push(`/read?category=${c.id}`)}
              onLog={() => router.push(`/log?category=${c.id}`)}
              onEdit={() => router.push(`/settings/category/${c.id}`)}
            />
          ))}
        </View>
      ) : (
        // Nothing is seeded, so this is a real first-launch screen for each side
        // in turn — it has to offer the way forward rather than describe it.
        <View style={styles.empty}>
          <Empty>{tr('today.empty', { vision: tr(VISION_LABEL[vision]) })}</Empty>
          <Button
            label={tr('common.addCategory')}
            icon="add-outline"
            onPress={() => router.push(`/settings/category/new?vision=${vision}`)}
          />
        </View>
      )}

      {/* Hadith tracking, only once a category exists — asked 2026-10-21. */}
      {hadith.length ? (
        <>
          <SectionHeader>{tr('htrack.todaySection')}</SectionHeader>
          <View style={styles.cards}>
            {hadith.map((h) => (
              <HadithCategoryCard key={h.category.id} s={h} />
            ))}
          </View>
        </>
      ) : null}

      {/* Last: the reading is what Today is for, and the routine is beside it. */}
      {prayerOn ? <PrayerCard /> : null}
      {prayerOn ? <QiblaCard /> : null}
      {duaOn ? <DuaCard /> : null}
    </Screen>
  );
}

/**
 * One category's card: where you got to, and when.
 *
 * The whole card opens the mushaf, because that is what the user came to do —
 * and since reading records itself, opening the mushaf *is* logging. The pencil
 * is the only other thing a card can do.
 *
 * **Except when the range is finished**, which is the one state this card could
 * not previously show. Then the bookmark is at the end of something completed
 * and "carry on from Al-Jathiyah 13" is the wrong sentence; what the user wants
 * is the same offer Tracking makes — go round again — so the card makes it here
 * too, where they already are.
 */
function CategoryCard({
  category,
  pagesToday,
  linesToday,
  part,
  standing,
  today,
  onRead,
  onLog,
  onEdit,
}: {
  category: Category;
  today: string;
  pagesToday: number;
  /** Lines read today on pages not logged whole, in pages. */
  linesToday: number;
  /** A page this category has part-read, for a target of under a page. */
  part: { page: number; earned: number } | null;
  /** Null until both underlying queries have run. See `progressBy`. */
  standing: { progress: RangeProgress; resume: ResumePoint } | null;
  onRead: () => void;
  /** Reading done away from the app — on paper, in salah — typed in by hand. */
  onLog: () => void;
  onEdit: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const wording = useWording();
  const hasBookmark = category.bookmarkSurah !== null && category.bookmarkAyah !== null;
  const when = formatLastRead(category.lastReadAt, wording);
  // `done > 0` as well as `remaining === 0`: a range nothing has been read in
  // yet is not one you have been through, and an empty round would otherwise
  // announce itself finished the moment its total was known.
  const progress = standing?.progress ?? null;
  const finished = progress !== null && progress.remaining === 0 && progress.done > 0;

  /**
   * The page tapping this card opens — which is the page the user is about to
   * read, not the one they have finished.
   *
   * `resume.page` is the reader's own answer, so the two cannot drift apart:
   * carry on after page 1 and it says 2, skip a page and it says the skipped
   * one, come to a fresh category and it says the first page of its range.
   * Falls back to the bookmark for the frame or two before the queries land,
   * because a number that appears and then corrects itself is worse than a
   * number that is a moment late.
   */
  const nextPage = finished ? null : (standing?.resume.page ?? category.bookmarkPage);
  /** Whether that page is a step back to fill a gap, rather than the next one. */
  const backfill = standing?.resume.reason === 'gap';

  /**
   * A category read on chosen weekdays (2026-10-24). On its other days it owes
   * nothing, so the card drops its target and says when it is next read
   * instead of where to carry on; each of its days starts the range afresh by
   * itself (`startDueRounds`), so it never offers another round either.
   */
  const days = parseDays(category.days);
  const offDay = days !== null && !isOnDay(days, today);
  const next = days ? nextOnDay(days, addDays(today, 1)) : null;
  const nextLine = next
    ? next === addDays(today, 1)
      ? tr('today.nextTomorrow')
      : tr('today.nextDay', { day: tr(`day.long.${parseDay(next).getDay()}` as 'day.long.5') })
    : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('today.readA11y', { name: category.name })}
      onPress={onRead}
      style={({ pressed }) => [
        styles.card,
        t.dark
          ? { ...panel(t), boxShadow: t.shadow }
          : {
              backgroundColor: t.surface,
              borderColor: t.line,
              boxShadow: t.shadow,
              // A wash of the category's own colour from the corner its band is on.
              experimental_backgroundImage: `linear-gradient(135deg, ${category.color}29 0%, ${t.surface} 60%)`,
            },
        pressed && styles.pressed,
      ]}>
      <View
        style={[
          styles.cardRule,
          {
            backgroundColor: category.color,
            experimental_backgroundImage: `linear-gradient(180deg, ${category.color} 0%, ${category.color}4D 100%)`,
          },
        ]}
      />

      <View style={styles.cardBody}>
        <View style={styles.cardTop}>
          <Ionicons name={category.icon as IconName} size={18} color={category.color} />
          <View style={styles.cardNames}>
            {/* One name, set in whichever script it was written in — there is no
                second Arabic field to sit on the other side of this row. */}
            <Name tone={t.textDim}>{category.name}</Name>
          </View>
          <GoalPill
            pagesToday={pagesToday}
            linesToday={linesToday}
            goal={finished || offDay ? 0 : category.dailyGoal}
            color={category.color}
          />
        </View>

        {finished ? (
          /* The whole range, done. Nothing is deleted by the button — the round
             is a watermark on the review ids — so this is safe to offer inline
             rather than behind a confirmation. See `startNextRound`. */
          <>
            <Text style={[styles.cardWhere, { color: t.leaf }, dir]}>
              {tr('today.rangeFinished')}
            </Text>
            <Text style={[styles.cardMetaText, { color: t.textDim }, dir]}>
              {tr('today.rangeFinishedBody', { count: progress.total, round: category.round })}
            </Text>
            {days ? (
              <Text style={[styles.cardMetaText, { color: t.leaf }, dir]}>{nextLine}</Text>
            ) : (
              <View style={styles.cardRound}>
                <Button
                  label={tr('tracking.startRound', { count: category.round + 1 })}
                  icon="refresh-outline"
                  variant="ghost"
                  onPress={() => {
                    void hapticSaved();
                    void startNextRound(category.id);
                  }}
                />
              </View>
            )}
          </>
        ) : hasBookmark ? (
          <>
            {/* The surah in both scripts on one line: the Arabic used to take a
                line of its own under the meta, and with two or three cards that
                was a screen of mostly empty space. */}
            <View style={styles.whereRow}>
              <Text style={[styles.cardWhere, styles.whereText, { color: t.text }]} numberOfLines={1}>
                {ayahLabel(category.bookmarkSurah!, category.bookmarkAyah!)}
              </Text>
              <Arabic size={font.md} color={t.textDim}>
                {ayahLabelAr(category.bookmarkSurah!, category.bookmarkAyah!)}
              </Arabic>
            </View>
            <View style={styles.cardMeta}>
              {offDay ? (
                <Text style={[styles.cardMetaText, { color: t.leaf }]}>{nextLine}</Text>
              ) : nextPage !== null ? (
                <Text style={[styles.cardMetaText, { color: t.leaf }]}>
                  {tr(backfill ? 'today.continueGap' : 'today.continueFrom', { page: nextPage })}
                </Text>
              ) : null}
              {when ? (
                <Text style={[styles.cardMetaText, { color: t.textDim }]}>· {when}</Text>
              ) : null}
            </View>
            {/* A page being read a few lines a day. Without it the card shows
                yesterday's bookmark and no badge, which is what "nothing was
                recorded" looks like. */}
            <PartLine part={part} />
          </>
        ) : (
          <>
            <Text style={[styles.cardWhere, { color: t.textDim }, dir]}>
              {tr('today.notStarted')}
            </Text>
            {/* Which page that is. A category tracking Al-Baqarah opens at page
                2, not at page 1, and saying so before the tap is the difference
                between a door and a surprise. */}
            {offDay ? (
              <Text style={[styles.cardMetaText, { color: t.leaf }]}>{nextLine}</Text>
            ) : nextPage !== null ? (
              <Text style={[styles.cardMetaText, { color: t.textDim }]}>
                {tr('today.startAt', { page: nextPage })}
              </Text>
            ) : null}
            {/* Started, in fact — a few lines of it. The card has no bookmark
                yet only because no page is finished yet. */}
            <PartLine part={part} />
          </>
        )}
      </View>

      <View style={styles.cardActions}>
        {/*
          Logging by hand, from the category it belongs to.

          The reader's Log button asks the same question, but it can only ask it
          about the category the reader happens to be recording into — and the
          reading being typed in here is precisely the reading that did not
          happen in the app: on paper, in salah, in someone else's mushaf. This
          is the one place where the category is already answered.
        */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('today.logA11y', { name: category.name })}
          hitSlop={12}
          onPress={onLog}
          style={({ pressed }) => [pressed && styles.pressed]}>
          <Ionicons name="add-circle-outline" size={20} color={t.textDim} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('today.editA11y', { name: category.name })}
          hitSlop={12}
          onPress={onEdit}
          style={({ pressed }) => [pressed && styles.pressed]}>
          <Ionicons name="create-outline" size={20} color={t.textDim} />
        </Pressable>
      </View>
    </Pressable>
  );
}

/**
 * Today against the category's target, as one label beside its name.
 *
 * This was a "+41" pill *and* a ring saying "41/40" — the same fact twice,
 * and the ring sat on the card's text. Reported 2026-10-03 as "double
 * tracking" and "the circle is not good". Now it is one pill: outlined while
 * the target is still ahead, filled in the category's colour once it is met.
 *
 * A target under a page is counted in lines, because "0/0.2" says nothing a
 * person can act on and "3/3 lines" does. With no target it is just the day's
 * count, and with nothing read and no target there is nothing to say.
 */
function GoalPill({
  pagesToday,
  linesToday,
  goal,
  color,
}: {
  pagesToday: number;
  linesToday: number;
  goal: number;
  color: string;
}) {
  const t = useTheme();
  const tr = useT();
  let label: string;
  let met = false;
  if (goal > 0 && goal < 1) {
    const done = Math.round((pagesToday + linesToday) * LINES_PER_PAGE);
    const want = Math.round(goal * LINES_PER_PAGE);
    met = done >= want;
    label = tr('today.goalPillLines', { done, goal: want });
  } else if (goal > 0) {
    met = pagesToday + linesToday >= goal;
    label = tr('today.goalPill', { done: pagesToday, goal: formatGoal(goal) });
  } else if (pagesToday > 0) {
    label = tr('today.donePill', { count: pagesToday });
  } else {
    return null;
  }
  return (
    <View
      style={[
        styles.pill,
        met ? { backgroundColor: color, borderColor: color } : { borderColor: `${color}99` },
      ]}>
      <Text style={[styles.pillText, { color: met ? t.onLeaf : t.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/**
 * The page this category is part-way through, in lines.
 *
 * Only ever drawn for a target of less than a page a day, where a page takes
 * days and has no review row until the last of them — see `src/lib/credit.ts`.
 * Gold, because it is the app's own bookkeeping rather than the user's reading.
 */
function PartLine({ part }: { part: { page: number; earned: number } | null }) {
  const t = useTheme();
  const tr = useT();
  if (!part) return null;
  return (
    <Text style={[styles.cardMetaText, { color: t.gold }]}>
      {tr('today.linesOnPage', {
        page: part.page,
        done: linesOf(part.earned),
        total: LINES_PER_PAGE,
      })}
    </Text>
  );
}

const styles = StyleSheet.create({
  hijri: { fontSize: font.xs, ...display.eyebrow, letterSpacing: 2.4 },
  // The sky's own gap, kept between the two lines now they share a button.
  hijriTap: { alignItems: 'center', gap: 4 },
  gregorian: { fontSize: font.sm },
  switch: { marginTop: space.lg },
  day: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginTop: space.lg },
  dayFigure: { fontSize: 30, ...display.figure },
  dayCaption: { fontSize: font.xs, maxWidth: 84, textAlign: 'center' },
  dayTiles: { flex: 1, gap: space.xs },
  due: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.xs,
  },
  dueTitle: { fontSize: font.sm, fontWeight: '700' },
  dueBody: { fontSize: font.xs },
  readTodayHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  readTodayTotal: { fontSize: font.md, ...display.figure },
  readTodayItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  readTodayDot: { width: 8, height: 8, borderRadius: 4 },
  readTodayName: { fontSize: font.sm },
  cards: { gap: space.sm },
  empty: { gap: space.lg, alignItems: 'flex-start' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.xl,
    paddingRight: space.lg,
    overflow: 'hidden',
  },
  cardRule: { width: 4, alignSelf: 'stretch' },
  cardBody: { flex: 1, paddingVertical: space.md, gap: space.xs },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  cardNames: { flex: 1 },
  cardWhere: { fontSize: font.lg, fontWeight: '700' },
  cardMeta: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  /** Left-aligned rather than stretched: it is an offer, not the card's job. */
  cardRound: { alignItems: 'flex-start', marginTop: space.xs },
  // A sentence, so the interface's own face — it was monospace, which also
  // kept it out of nastaliq in Urdu. Only the digits are made to line up.
  cardMetaText: { fontSize: font.sm, fontVariant: ['tabular-nums'] },
  whereRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  whereText: { flexShrink: 1 },
  pill: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 1 },
  pillText: { fontSize: font.xs, fontWeight: '700', fontVariant: ['tabular-nums'] },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: 0.6 },
});
