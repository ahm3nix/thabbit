import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { trackedPagesQuery } from '@/db/bookmark';
import {
  categoriesForVisionQuery,
  categoryRangesQuery,
  startNextRound,
  updateCategory,
} from '@/db/categories';
import { creditsQuery } from '@/db/credit';
import { mistakesByPageQuery, pageSecondsQuery } from '@/db/marks';
import { setPageLines } from '@/db/pageLines';
import { logPageSpan } from '@/db/reading';
import { clearLoggedData } from '@/db/reset';
import { pageStateForVisionQuery } from '@/db/schedule';
import { setSolid, useSolidPages } from '@/db/solid';
import { collectSummary } from '@/db/summaryData';
import { type Category, type CategoryRange } from '@/db/schema';
import {
  inSpans,
  mergeSpans,
  pagesOfSpans,
  remainingSplit,
  spansProgress,
  spansSize,
  type PageRange,
  type RangeProgress,
} from '@/lib/bookmark';
import { earnsByLine, linesOf, pagesAndLines } from '@/lib/credit';
import { addDays, parseDay, type DayStr } from '@/lib/dates';
import {
  forecastFinish,
  formatPerDay,
  observedPace,
  pagesOn,
  targetKeeping,
  PACE_WINDOW_DAYS,
} from '@/lib/pace';
import { localeTag, type Lang } from '@/lib/i18n';
import { pagesOfJuz } from '@/lib/mushaf';
import { AYAHS_PER_PAGE, ayahLabel } from '@/lib/mushafNav';
import { ayahsInAll, coversWholeMushaf, describeRanges, spansOf } from '@/lib/range';
import { parseDays } from '@/lib/weekdays';
import { describeDuration, medianSeconds } from '@/lib/stats';
import {
  hotspots,
  needsRevising,
  strengthByPage,
  summariseStrength,
  type PageStrength,
  type ScheduleRow,
} from '@/lib/strength';
import { buildSummary } from '@/lib/summary';
import { hapticRejected, hapticSaved, hapticSelect } from '@/lib/haptics';
import { LINE, LINES_PER_PAGE, roundTarget } from '@/lib/target';
import { useToday } from '@/state/devClock';
import { useFeature } from '@/state/featurePrefs';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { useVisionPrefs, VISION_LABEL } from '@/state/visionPrefs';
import { display, font, fonts, radius, space, useTheme } from '@/theme';
import { HeroSky } from '@/ui/HeroSky';
import { ProgressOrbit } from '@/ui/ProgressRing';
import { Body, Button, Card, Chip, Empty, Label, nameStyle, SectionHeader, Stepper } from '@/ui/kit';
import { JuzGrid, type TileStyle } from '@/ui/JuzGrid';
import { PageSheet, type PageSheetState } from '@/ui/PageSheet';
import { SelectionBar, type Selection } from '@/ui/SelectionBar';
import { SlipSheet } from '@/ui/SlipSheet';
import { CategorySwitch } from '@/ui/CategorySwitch';
import { Screen } from '@/ui/Screen';
import { TargetPicker, targetLabel } from '@/ui/TargetPicker';
import { HadithTracking } from '@/ui/HadithBoard';
import { VisionSwitch } from '@/ui/VisionSwitch';

type Translate = ReturnType<typeof useT>;

/**
 * "read today", "read yesterday", "read 12 days ago".
 *
 * The one line on a weak-page row that says *why* it is weak. A strength band
 * is a colour and a colour is a comparison; the number of days is the fact
 * underneath it, and it is the thing somebody checks the app against their own
 * memory with.
 */
/** "4 min", "3m 20s", "45s" — see `describeDuration` for why seconds drop. */
function durationLabel(tr: Translate, seconds: number): string {
  const { minutes, seconds: rest } = describeDuration(seconds);
  if (!minutes) return tr('tracking.seconds', { count: rest });
  if (!rest) return tr('tracking.minutes', { count: minutes });
  return tr('tracking.minutesSeconds', { minutes, seconds: rest });
}

function whenRead(tr: Translate, daysSince: number): string {
  if (daysSince <= 0) return tr('strength.readToday');
  return tr('strength.readDaysAgo', { count: daysSince });
}

const WEEKS = 26;

/**
 * Offered daily targets, so a common one is a tap rather than ten taps.
 *
 * **A half page is on the list**, and it is not a curiosity: someone holding
 * down a long range beside everything else in their day reads half a page and
 * that is the promise they can keep. Whole pages are what get *recorded* — a
 * review is a page — but the target is a rate, and a rate is allowed a
 * fraction. Half a page a day is a page every other day, which the forecast
 * already knows how to work with.
 */
const TARGETS = [0.5, 1, 2, 3, 5, 10] as const;

/** The step the target moves in, matching the smallest one offered. */
const TARGET_STEP = 0.5;

/**
 * Tracking.
 *
 * One category at a time: the stretch of mushaf it works through, how much of it
 * has been read, **when it will be finished at the rate it is actually going**,
 * the wall for the same range, and the counts underneath.
 *
 * This screen used to be Goals, with tracking beneath it. The two were the same
 * object described twice — a span of pages, moved by the same reading, drawn as
 * the same bar — so the goal half is gone and the arithmetic it existed for now
 * runs on the tracked range itself. Nothing has to be promised for a date to be
 * given: set a range, read, and the forecast follows.
 */
export default function TrackingScreen() {
  const router = useRouter();
  const tr = useT();
  const lang = useLang();
  const today = useToday();
  const { vision, setVision } = useVisionPrefs();
  const canShare = useFeature('summary');
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  /** The Qur'an's categories, or the hadith ones — see `VisionSwitch`'s third side. */
  const [side, setSide] = useState<'quran' | 'hadith'>('quran');
  /** The board's selection, while one is being made — floated over the screen. */
  const [selection, setSelection] = useState<Selection | null>(null);

  /**
   * The month, as a message.
   *
   * Gathered on the tap rather than subscribed — see `collectSummary` — and
   * handed to React Native's own `Share`, not `expo-sharing`. The difference
   * matters: `expo-sharing` shares a *file*, which is right for a backup and
   * wrong for this. What a teacher wants is a few lines in WhatsApp, and a
   * message is not a download.
   *
   * A dismissed share sheet is a decision, not a failure, and says nothing.
   */
  async function shareSummary() {
    setSharing(true);
    setShareError(null);
    try {
      const data = await collectSummary(today);
      const text = buildSummary(data, tr, (d) =>
        new Date(`${d}T00:00:00`).toLocaleDateString(localeTag(lang), {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
      );
      await Share.share({ message: text });
    } catch {
      await hapticRejected();
      setShareError(tr('summary.shareFailed'));
    } finally {
      setSharing(false);
    }
  }

  const { data: categories } = useLiveQuery(
    useMemo(() => categoriesForVisionQuery(vision), [vision]),
    [vision],
  );

  const [selectedId, setSelectedId] = useState<number | null>(null);
  // Falling back to the first category means switching side never leaves the
  // previous side's selection showing, and deleting one never blanks the screen.
  const selected = categories?.find((c) => c.id === selectedId) ?? categories?.[0] ?? null;

  useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  }, [selected, selectedId]);

  return (
    <View style={styles.fill}>
    <Screen>
      <VisionSwitch
        value={vision}
        onChange={(v) => {
          setSide('quran');
          setVision(v);
        }}
        hadith={side === 'hadith'}
        onHadith={() => setSide('hadith')}
      />

      {side === 'hadith' ? (
        <HadithTracking />
      ) : categories?.length ? (
        <>
          <View style={styles.catSwitch}>
            <CategorySwitch items={categories} selectedId={selected?.id} onSelect={setSelectedId} />
          </View>

          {canShare ? (
            <View style={styles.shareRow}>
              <Button
                label={tr('summary.share')}
                variant="ghost"
                icon="share-social-outline"
                disabled={sharing}
                onPress={() => void shareSummary()}
              />
              {shareError ? <Body dim>{shareError}</Body> : null}
            </View>
          ) : null}

          {selected ? (
            <CategoryTracking
              category={selected}
              today={today}
              /*
                A tile is a page of *this* category's range, so opening it is
                reading this category — and it has to arrive in the reader
                saying so. Without the id the reader opens as free reading, the
                fifteen seconds pass, and nothing is recorded: the user watches
                the tile they tapped stay empty. `?page=` still wins over the
                resume point, so the tap lands where it was aimed.
              */
              onOpenPage={(page) => router.push(`/read?page=${page}&category=${selected.id}`)}
              onEdit={() => router.push(`/settings/category/${selected.id}`)}
              onSelection={setSelection}
            />
          ) : null}
        </>
      ) : (
        <View style={styles.empty}>
          <Empty>{tr('tracking.empty', { vision: tr(VISION_LABEL[vision]) })}</Empty>
          <Button
            label={tr('common.addCategory')}
            icon="add-outline"
            onPress={() => router.push(`/settings/category/new?vision=${vision}`)}
          />
        </View>
      )}
    </Screen>
    {selection && side === 'quran' ? <SelectionBar selection={selection} /> : null}
    </View>
  );
}

/** One category's range, its pace, its grid and the counts for the same work. */
function CategoryTracking({
  category,
  today,
  onOpenPage,
  onEdit,
  onSelection,
}: {
  category: Category;
  today: DayStr;
  onOpenPage: (page: number) => void;
  onEdit: () => void;
  /** Several boxes selected, for the bar the screen floats over the board. */
  onSelection: (selection: Selection | null) => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  /** The page whose box was tapped, while its sheet is open. */
  const [sheetPage, setSheetPage] = useState<number | null>(null);
  const solid = useSolidPages();

  /**
   * The stretches this category works through — as many as it has.
   *
   * `useLiveQuery` on its own table, so adding a range in the editor repaints
   * this screen without a round trip through the categories query.
   */
  const { data: rangeRows, updatedAt: rangesLoadedAt } = useLiveQuery(
    useMemo(() => categoryRangesQuery(category.id), [category.id]),
    [category.id],
  );
  const ranges: CategoryRange[] = useMemo(() => rangeRows ?? [], [rangeRows]);
  const spans = useMemo(() => spansOf(ranges), [ranges]);
  const whole = useMemo(() => coversWholeMushaf(ranges), [ranges]);
  const ayahs = useMemo(() => ayahsInAll(ranges), [ranges]);

  /**
   * Every page this category has covered this round, and the day it was first
   * read.
   *
   * One query for progress *and* pace, because they are two readings of the same
   * fact: the count of these rows is how far through the range you are, and the
   * dates on them are how fast you got there. The range is applied here rather
   * than in SQL — see `trackedPagesQuery` — so adding a range does not rebuild
   * the query, only what is counted out of it.
   */
  const { data: rows } = useLiveQuery(
    useMemo(
      () => trackedPagesQuery(category.id, category.roundFrom),
      [category.id, category.roundFrom],
    ),
    // The effect's own dependencies. A value used only in the useMemo above
    // builds a new query that never resubscribes — see the same note in Today.
    // `roundFrom` belongs here for that reason: starting the next round changes
    // nothing but this number, and the bar has to empty when it does.
    [category.id, category.roundFrom],
  );

  /**
   * Only the pages inside one of the ranges, on both counts.
   *
   * `firstDates` feeds the pace, so it has to be filtered the same way the
   * progress is: reading done outside everything this category tracks is real
   * revision, counted on the wall and in the streak, but it is not progress
   * through *this* range and letting it set the pace would forecast a finish
   * from work that never brings the end nearer.
   */
  const inRange = useMemo(
    () => (rows ?? []).filter((r) => inSpans(spans, r.page)),
    [rows, spans],
  );
  const coveredPages = useMemo(() => new Set(inRange.map((r) => r.page)), [inRange]);
  /**
   * Pages this round read *outside* the range — revision of something this
   * category does not track. Invisible while the board showed only the range's
   * juz; with all thirty on screen, a page read and drawn as untouched would be
   * the board contradicting the reader.
   */
  const outsideRead = useMemo(
    () => new Set((rows ?? []).filter((r) => !inSpans(spans, r.page)).map((r) => r.page)),
    [rows, spans],
  );

  /**
   * Lines read on pages not logged whole, as the line count — what the wall
   * draws as a box filled from the top. Asked for on 2026-10-09: "add line wall
   * in wall of Quran". Tracking's rule, as everywhere: inside the range, on a
   * page this round has not logged.
   */
  const { data: wallCredits } = useLiveQuery(creditsQuery);
  const linesOn = useMemo(() => {
    const map = new Map<number, number>();
    for (const c of wallCredits ?? []) {
      if (c.categoryId !== category.id || coveredPages.has(c.page) || !inSpans(spans, c.page)) continue;
      const lines = linesOf(c.earned);
      if (lines > 0) map.set(c.page, Math.min(lines, LINES_PER_PAGE - 1));
    }
    return map;
  }, [wallCredits, category.id, coveredPages, spans]);
  /**
   * Boxes picked for one action — started by a long press. See `SelectionBar`.
   * Null when not selecting; a tap then opens the page's sheet as before.
   */
  const [picking, setPicking] = useState<ReadonlySet<number> | null>(null);
  useEffect(() => {
    if (!picking) {
      onSelection(null);
      return;
    }
    const pages = [...picking].sort((a, b) => a - b);
    const logged = (p: number) => coveredPages.has(p) || outsideRead.has(p);
    const toLog = pages.filter((p) => !logged(p));
    // A part-read page has lines to take back even though it is not logged.
    // Reported 2026-11-17: half a page read showed "Remove (0)" and could not
    // be cleared. `clearLoggedData` already clears line credit for the pages
    // it is given; the bar just never handed them over.
    const toRemove = pages.filter((p) => logged(p) || linesOn.has(p));
    onSelection({
      pages,
      toLog: toLog.length,
      toRemove: toRemove.length,
      onLog: () => {
        setPicking(null);
        void hapticSaved();
        // One call per run of pages, as "Several pages" in the log sheet does.
        void (async () => {
          for (const run of mergeSpans(toLog.map((p) => ({ from: p, to: p })))) {
            await logPageSpan({ categoryId: category.id, from: run.from, to: run.to, date: today });
          }
        })();
      },
      onRemove: () => {
        setPicking(null);
        void hapticSaved();
        void clearLoggedData({ categoryId: category.id, pages: toRemove, rounds: 'current' });
      },
      onDone: () => setPicking(null),
    });
  }, [picking, coveredPages, outsideRead, linesOn, category.id, today, onSelection]);
  // Leaving the category, or the screen, takes the bar with it.
  useEffect(() => () => onSelection(null), [onSelection]);

  /** When this round first logged each page — what the sheet says about it. */
  const firstDateOf = useMemo(
    () => new Map((rows ?? []).map((r) => [r.page, r.firstDate as DayStr])),
    [rows],
  );
  /**
   * The day each page was first *read* — leaving out pages written down as read
   * before today, which fill the bar but are no one day's work. The pace, the
   * daily target and "read today" all count from these. See `reviews.earlier`.
   */
  const firstDates = useMemo(
    () => inRange.flatMap((r) => (r.readDate ? [r.readDate as DayStr] : [])),
    [inRange],
  );
  const progress = useMemo(() => spansProgress(spans, coveredPages), [spans, coveredPages]);
  /** The same "to go" figure, split into what is ahead and what was skipped. */
  const split = useMemo(
    () => remainingSplit(spans, coveredPages, category.bookmarkPage),
    [spans, coveredPages, category.bookmarkPage],
  );

  /**
   * How well every page on this side of the app is holding, and where the slips
   * have gathered — the two tables the app has been writing and never reading.
   *
   * Keyed by *vision*, not by category, and that is the right grain: a page is
   * strong or weak in your memory, not strong under Sabaq and weak under
   * Muraja'ah. The range below is what narrows it to this card's business.
   *
   * The subscriptions stand whether or not the extras are on — two selects over
   * tables capped at 604 and at however many pages have ever been stumbled on,
   * which is not worth branching a hook over. What the switches gate is the
   * arithmetic below and everything drawn from it, so an extra that is off costs
   * nothing per render and nothing on screen.
   */
  const strengthOn = useFeature('strength');
  const mistakesOn = useFeature('mistakes');
  const { data: scheduleRows } = useLiveQuery(
    useMemo(() => pageStateForVisionQuery(category.vision), [category.vision]),
    [category.vision],
  );
  const { data: mistakeRows } = useLiveQuery(
    useMemo(() => mistakesByPageQuery(category.vision), [category.vision]),
    [category.vision],
  );

  const byStrength = useMemo(
    () =>
      strengthOn
        ? strengthByPage((scheduleRows ?? []) as ScheduleRow[], today)
        : new Map<number, PageStrength>(),
    [strengthOn, scheduleRows, today],
  );
  const weakest = useMemo(
    () =>
      strengthOn
        ? needsRevising({
            rows: (scheduleRows ?? []) as ScheduleRow[],
            today,
            // Only this card's stretch of mushaf. Being told that a page of
            // al-Baqarah has gone quiet while you are revising juz 30 is true
            // and useless.
            inRange: (p) => inSpans(spans, p),
            limit: 8,
          })
        : [],
    [strengthOn, scheduleRows, today, spans],
  );
  const slipPages = useMemo(
    () =>
      mistakesOn
        ? hotspots(
            (mistakeRows ?? []).map((r) => ({
              page: r.page,
              mistakes: r.mistakes,
              lastDate: r.lastDate as DayStr,
              lines: r.lines,
            })),
            8,
          )
        : [],
    [mistakesOn, mistakeRows],
  );

  /**
   * Which question the grid is answering: *what have I read*, or *what is still
   * holding*.
   *
   * A switch rather than a blend. One colour meaning both would be a colour
   * meaning neither — a filled tile is a page you read, a green tile is a page
   * that is still there, and the same square cannot honestly say both at once.
   */
  const [wallMode, setWallMode] = useState<'read' | 'strength'>('read');

  /** The range as a whole, in the strength mode's own terms. */
  const wall = useMemo(
    () => summariseStrength({ pages: pagesOfSpans(spans), byPage: byStrength }),
    [spans, byStrength],
  );
  // Turning the extra off has to put the grid back, not leave it stuck on a
  // mode whose control has just disappeared.
  useEffect(() => {
    if (!strengthOn && wallMode === 'strength') setWallMode('read');
  }, [strengthOn, wallMode]);

  /**
   * How long a page usually takes on this side, over the same window the
   * heatmap covers.
   *
   * Per vision rather than per category, because the figure is about *you*
   * reading, not about a list — and because a category with three pages in it
   * would otherwise report a median of three readings. The window keeps it a
   * statement about how you read now rather than an average over a year.
   */
  const timingOn = useFeature('timing');
  const { data: secondsRows } = useLiveQuery(
    useMemo(() => pageSecondsQuery(addDays(today, -(WEEKS * 7 - 1)), category.vision), [today, category.vision]),
    [today, category.vision],
  );
  const perPage = useMemo(
    () => (timingOn ? medianSeconds((secondsRows ?? []).map((r) => r.seconds)) : null),
    [timingOn, secondsRows],
  );

  /**
   * The grid *is* the progress bar. Pages outside this category's range are bare
   * outlines so the range itself reads at a glance, and a covered page takes the
   * category's own colour — the same colour as its chip and its card on Today,
   * so the eye connects the three without needing a legend.
   */
  const tileStyle = (page: number): TileStyle => {
    const dot = solid.has(page) ? t.solid : undefined;
    /*
     * Outside the range: white by day, an outline by night — "if it doesn't
     * have range it shows white". Read anyway, it is ringed in the category's
     * colour, so revision outside the range is still on the board.
     */
    if (!inSpans(spans, page)) {
      const fill = t.dark ? 'transparent' : '#FFFFFF';
      return outsideRead.has(page)
        ? { fill, border: category.color, borderWidth: 2, dot }
        : { fill, border: t.tileEmptyLine, dot };
    }
    if (wallMode === 'strength') {
      /*
       * A page with no schedule is a page never read, and it takes the *empty*
       * tile rather than the weakest colour. The ramp's last stop means "you
       * knew this and it has gone"; an unread page means "you have not been
       * here". Painting the second as the first would put a wall of alarm in
       * front of anybody who has just set a range.
       */
      const s = byStrength.get(page);
      if (!s) return { fill: t.tileEmpty, border: t.tileEmptyLine, dot };
      return { fill: t.strengthRamp[s.band], dot };
    }
    if (coveredPages.has(page)) return { fill: category.color, dot };
    const lines = linesOn.get(page);
    if (lines) {
      return { fill: `${category.color}${t.dark ? '66' : '4D'}`, part: lines / LINES_PER_PAGE, partFill: category.color, dot };
    }
    /*
     * In the range and not read yet: a light wash of the category's colour,
     * so setting a range shows where it is before a page of it is read.
     * Reported 2026-10-03 — in the dark theme the old empty tile and the
     * outside-the-range outline were the same near-black, and setting a range
     * changed nothing you could see.
     */
    return { fill: `${category.color}${t.dark ? '66' : '4D'}`, dot };
  };

  const sheetState: PageSheetState | null =
    sheetPage === null
      ? null
      : {
          page: sheetPage,
          inRange: inSpans(spans, sheetPage),
          loggedOn:
            coveredPages.has(sheetPage) || outsideRead.has(sheetPage)
              ? formatDay(firstDateOf.get(sheetPage)!, lang)
              : null,
          lines: linesOn.get(sheetPage) ?? 0,
          solid: solid.has(sheetPage),
        };
  /** The Mistakes row whose slips are open in a sheet. */
  const [slipPage, setSlipPage] = useState<number | null>(null);
  const onPressPage = (page: number) => {
    hapticSelect();
    if (picking) {
      const next = new Set(picking);
      if (next.has(page)) next.delete(page);
      else next.add(page);
      setPicking(next);
      return;
    }
    setSheetPage(page);
  };
  const onLongPressPage = (page: number) => {
    void hapticSaved();
    setPicking(new Set(picking ?? []).add(page));
  };
  /** While selecting, a juz number takes or drops its whole row. */
  const onPressJuz = (juz: number) => {
    if (!picking) return;
    hapticSelect();
    const row = pagesOfJuz(juz);
    const next = new Set(picking);
    const all = row.every((p) => next.has(p));
    for (const p of row) {
      if (all) next.delete(p);
      else next.add(p);
    }
    setPicking(next);
  };

  /*
   * Nothing until the ranges are in.
   *
   * `useLiveQuery` hands back `[]` before it has run as well as for a category
   * that tracks the whole mushaf, and the two mean opposite things here — so
   * every card below would spend a frame saying "the whole mushaf, 604 pages"
   * and then redraw as "Al-Baqarah, 49 pages", with the bar and the forecast
   * lurching with it. `updatedAt` is the only signal that tells them apart.
   */
  if (rangesLoadedAt === undefined) return null;

  return (
    <>
      {/* How far through the range, as the orbit chosen in the preview: the
          star rides the arc to the page you have reached. */}
      <View style={styles.orbit}>
        <HeroSky compact framed>
          <ProgressOrbit progress={progress.fraction} track={`${t.sky.text}1F`}>
            <Text style={[styles.orbitName, nameStyle(category.name, font.xs), { color: t.sky.gold }]} numberOfLines={1}>
              {category.name}
            </Text>
            <Text style={[styles.orbitFigure, { color: t.sky.text }]}>{`${Math.round(progress.fraction * 100)}%`}</Text>
            <Text style={[styles.orbitSub, { color: t.sky.textDim }]}>
              {tr('tracking.toGo', { count: progress.remaining })}
            </Text>
          </ProgressOrbit>
        </HeroSky>
      </View>

      <Card>
        <Text style={[styles.range, { color: t.text }]}>{describeRanges(ranges, tr)}</Text>
        {/* Only from the second time through. "Round 1" on a range nobody has
            finished yet is a label for a thing that has not happened. */}
        {category.round > 1 ? (
          <Label tone={category.color}>{tr('tracking.round', { count: category.round })}</Label>
        ) : null}
        <Body dim>
          {whole
            ? tr('tracking.wholeMushaf', { count: spansSize(spans) })
            : // The ayah count only when the range was set in ayahs: it is the
              // number that user is holding, and pages are the number the app
              // counts in. Saying both is the only honest way round it.
              //
              // The page span is gone from this line. With several ranges there
              // is no single "from x to y" to state, and the one that could be
              // stated — first page to last — is the misleading number this
              // whole feature exists to stop being printed. The count is the
              // union, which is true however many pieces it comes in.
              (ayahs > 0 ? tr('tracking.ayahPrefix', { count: ayahs }) : '') +
              tr('tracking.rangeCount', {
                count: spansSize(spans),
                ranges: ranges.length,
              })}
        </Body>

        <View style={styles.countRow}>
          <Text style={[styles.count, { color: category.color }]}>
            {tr('common.of', { done: progress.done, total: progress.total })}
          </Text>
          <Text style={[styles.countDim, { color: t.textDim }]}>
            {tr('tracking.toGo', { count: progress.remaining })}
          </Text>
        </View>

        {/*
          Where the pages that are left actually are.
          
          Only when some of them are behind the bookmark, because otherwise "21
          to go" needs no explaining. When some are, it needs a great deal:
          reported on device as the app being unable to subtract — twenty-one to
          go with six pages of mushaf ahead of him, the other fifteen skipped
          weeks earlier and invisible among four hundred filled tiles.
        */}
        {split.skipped > 0 ? (
          <>
            <Body dim>
              {tr('tracking.remainingSplit', {
                ahead: tr('common.pages', { count: split.ahead }),
                skipped: tr('common.pages', { count: split.skipped }),
              })}
            </Body>
            {split.firstSkipped !== null ? (
              <Button
                label={tr('tracking.goToSkipped', { page: split.firstSkipped })}
                variant="ghost"
                icon="return-up-back-outline"
                onPress={() => onOpenPage(split.firstSkipped!)}
              />
            ) : null}
          </>
        ) : null}

        {category.bookmarkSurah !== null && category.bookmarkAyah !== null ? (
          <Body dim>
            {tr('tracking.lastRead', {
              where: ayahLabel(category.bookmarkSurah, category.bookmarkAyah),
            })}
            {category.bookmarkPage !== null
              ? ` · ${tr('today.page', { page: category.bookmarkPage })}`
              : ''}
          </Body>
        ) : (
          <Body dim>{tr('tracking.nothingRead')}</Body>
        )}

        {/* Only once there is something to say. A median of nothing is
            nothing, and "a page takes 0 min" is worse than no line at all. */}
        {perPage !== null ? (
          <Body dim>{`${durationLabel(tr, perPage)} · ${tr('tracking.aPageTakes')}`}</Body>
        ) : null}

        <Button label={tr('tracking.changeRange')} variant="ghost" icon="create-outline" onPress={onEdit} />
      </Card>

      <PlanCard
        category={category}
        progress={progress}
        firstDates={firstDates}
        today={today}
        ayahs={ayahs}
        spans={spans}
        coveredPages={coveredPages}
      />

      {/*
        Worth going back to — the list the app could always have produced and
        never did.

        Above the grid, because it is the answer and the grid is the evidence:
        somebody opening this screen in the morning wants the pages, not a field
        of six hundred tiles to search. Tapping a row opens the mushaf there,
        recording into this category, exactly as a tile does.
      */}
      {strengthOn ? (
        <>
          <SectionHeader>{tr('strength.needsRevising')}</SectionHeader>
          <Card>
            {weakest.length ? (
              <View style={styles.weakList}>
                {weakest.map((p) => (
                  <Pressable
                    key={p.page}
                    accessibilityRole="button"
                    accessibilityLabel={tr('strength.rowA11y', {
                      page: p.page,
                      when: whenRead(tr, p.daysSince),
                    })}
                    onPress={() => onOpenPage(p.page)}
                    style={({ pressed }) => [
                      styles.weakRow,
                      { borderColor: t.line, backgroundColor: t.surfaceAlt },
                      pressed && styles.pressed,
                    ]}>
                    <View style={[styles.weakDot, { backgroundColor: t.strengthRamp[p.band] }]} />
                    <Text style={[styles.weakPage, { color: t.text }]}>
                      {tr('common.page', { page: p.page })}
                    </Text>
                    <Text style={[styles.weakWhen, { color: t.textDim }]} numberOfLines={1}>
                      {whenRead(tr, p.daysSince)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Body dim>
                {(scheduleRows ?? []).length ? tr('strength.nothingDue') : tr('strength.noData')}
              </Body>
            )}
          </Card>
        </>
      ) : null}

      <SectionHeader>{tr('tracking.theMushaf')}</SectionHeader>
      <Card>
        {/* Inside the card, not in the section header's action slot. That slot
            exists, but it sits on the ornamental rule between the label and the
            rosette — and two chips there squeeze the one piece of decoration the
            screen has. The control belongs with the thing it controls anyway. */}
        {strengthOn ? (
          <View style={styles.wallModes}>
            <Chip
              label={tr('strength.coverage')}
              a11y={tr('strength.switchA11y', { mode: tr('strength.coverage') })}
              selected={wallMode === 'read'}
              onPress={() => {
                hapticSelect();
                setWallMode('read');
              }}
            />
            <Chip
              label={tr('strength.show')}
              a11y={tr('strength.switchA11y', { mode: tr('strength.show') })}
              selected={wallMode === 'strength'}
              onPress={() => {
                hapticSelect();
                setWallMode('strength');
              }}
            />
          </View>
        ) : null}
        <Body dim>
          {wallMode === 'strength' ? tr('strength.explain') : tr('tracking.mushafHint')}
        </Body>
        {/* What the colours add up to, before the eye has finished counting
            tiles. Only the two figures that are actionable: what is due, and
            what has not been touched at all. */}
        {wallMode === 'strength' ? (
          <Body dim>
            {[
              tr('strength.due', { count: wall.due }),
              tr('strength.unread', { count: wall.unread }),
            ].join(' · ')}
          </Body>
        ) : null}
        <JuzGrid
          strips
          tileStyle={tileStyle}
          onPressPage={onPressPage}
          onLongPressPage={onLongPressPage}
          onPressJuz={picking ? onPressJuz : undefined}
          selected={picking ?? undefined}
          // All thirty juz, as asked for on 2026-10-16. A juz the range does
          // not touch has no count to give.
          rowLabel={(juz) => {
            const mine = pagesOfJuz(juz).filter((p) => inSpans(spans, p));
            if (!mine.length) return undefined;
            return `${mine.filter((p) => coveredPages.has(p)).length}/${mine.length}`;
          }}
        />
        {wallMode === 'read' ? (
          <View style={styles.legend}>
            <LegendItem fill={`${category.color}${t.dark ? '66' : '4D'}`} label={tr('tracking.legendRange')} />
            <LegendItem
              fill={`${category.color}${t.dark ? '66' : '4D'}`}
              part={{ share: 0.4, fill: category.color }}
              label={tr('tracking.legendLines')}
            />
            <LegendItem fill={category.color} label={tr('tracking.legendLogged')} />
            <LegendItem fill={t.tileEmpty} dot={t.solid} label={tr('tracking.legendSolid')} />
            <LegendItem fill={t.dark ? 'transparent' : '#FFFFFF'} label={tr('tracking.legendOutside')} />
            {outsideRead.size ? (
              <LegendItem
                fill={t.dark ? 'transparent' : '#FFFFFF'}
                border={category.color}
                label={tr('tracking.legendOutsideRead')}
              />
            ) : null}
          </View>
        ) : null}
        {wallMode === 'strength' ? (
          <View style={styles.rampLegend}>
            <Text style={[styles.rampLabel, { color: t.textDim }]}>{tr('strength.strong')}</Text>
            {t.strengthRamp.map((c, i) => (
              <View key={i} style={[styles.rampStop, { backgroundColor: c }]} />
            ))}
            <Text style={[styles.rampLabel, { color: t.textDim }]}>{tr('strength.weak')}</Text>
          </View>
        ) : null}
      </Card>

      {/* Where you slip — under the grid, because it is a different kind of
          answer: the wall is about time passing, this is about the page itself. */}
      {mistakesOn ? (
        <>
          <SectionHeader>{tr('hotspot.title')}</SectionHeader>
          <Card>
            <Body dim>{tr('hotspot.hint')}</Body>
            {slipPages.length ? (
              <>
                <View style={styles.weakList}>
                  {slipPages.map((h) => (
                    <Pressable
                      key={h.page}
                      accessibilityRole="button"
                      accessibilityLabel={tr('hotspot.rowA11y', {
                        page: h.page,
                        count: h.mistakes,
                      })}
                      onPress={() => {
                        hapticSelect();
                        setSlipPage(h.page);
                      }}
                      style={({ pressed }) => [
                        styles.weakRow,
                        { borderColor: t.line, backgroundColor: t.surfaceAlt },
                        pressed && styles.pressed,
                      ]}>
                      <View style={[styles.weakDot, { backgroundColor: t.ember }]} />
                      <Text style={[styles.weakPage, { color: t.text }]}>
                        {tr('common.page', { page: h.page })}
                      </Text>
                      {h.lines.length ? (
                        <Text style={[styles.slipLines, { color: t.textDim }]} numberOfLines={1}>
                          {tr('hotspot.lines', { lines: h.lines.join(', ') })}
                        </Text>
                      ) : null}
                      <Text style={[styles.weakWhen, { color: t.ember }]} numberOfLines={1}>
                        {tr('hotspot.row', { count: h.mistakes })}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <Body dim>{tr('hotspot.none')}</Body>
            )}
          </Card>
        </>
      ) : null}

      <SlipSheet
        page={slipPage}
        vision={category.vision}
        onClose={() => setSlipPage(null)}
        onOpen={(page) => {
          setSlipPage(null);
          onOpenPage(page);
        }}
        formatDate={(day) => formatDay(day, lang)}
      />

      <PageSheet
        state={sheetState}
        categoryName={category.name}
        color={category.color}
        onClose={() => setSheetPage(null)}
        onOpen={(page) => {
          setSheetPage(null);
          onOpenPage(page);
        }}
        onLog={(page) => {
          setSheetPage(null);
          void hapticSaved();
          void logPageSpan({ categoryId: category.id, from: page, to: page, date: today });
        }}
        onRemove={(page) => {
          setSheetPage(null);
          void hapticSaved();
          void clearLoggedData({ categoryId: category.id, pages: [page], rounds: 'current' });
        }}
        onSolid={(page, on) => void setSolid(page, on)}
        onLines={(page, lines) => {
          setSheetPage(null);
          void hapticSaved();
          void setPageLines({ categoryId: category.id, page, lines, today });
        }}
      />
    </>
  );
}

/**
 * The reading plan — one card, one date.
 *
 * **This was two cards, and before that one card with two dates on it.** The
 * app measured a pace and stated a finish date; the user named a pages-a-day
 * and got a second one. Both were honest and they never agreed, because they
 * were answers to different questions asked in the same words, and every
 * rewrite of the wording left the reader holding two dates and deciding which
 * to believe. That is not a copy problem.
 *
 * So there is one date, and a rule for where it comes from:
 *
 *  - **A daily goal is set** → the date follows the goal. It is a plan, and a
 *    plan's date should move when the work moves and not otherwise. Read twenty
 *    pages today and the pages left drop by twenty and the date jumps in; read
 *    nothing and today rolls on without it, so the date slides out by a day on
 *    its own. Both are what the user expects, and neither needs explaining.
 *  - **No goal** → the date follows the measured pace, because it is the only
 *    answer there is.
 *
 * **The measured pace still appears, as a row rather than a rival.** "Daily
 * average" sits directly under "Daily goal", which is the one place the two
 * numbers can be compared without either pretending to be the answer — the
 * confusion was never the 0.6, it was the 0.6 carrying a date of its own.
 *
 * The one time a second date is drawn is when the goal is being missed. Then it
 * is not a competing forecast but the consequence of the shortfall, printed
 * under "you are twelve pages behind" where it reads as the warning it is.
 */
function PlanCard({
  category,
  progress,
  firstDates,
  today,
  ayahs,
  spans,
  coveredPages,
}: {
  category: Category;
  progress: RangeProgress;
  /** The day each covered page was first read. */
  firstDates: readonly DayStr[];
  today: DayStr;
  /** Ayat in the range when it was named in ayat, 0 otherwise. */
  ayahs: number;
  /** What the category tracks, so lines read elsewhere are not counted as progress here. */
  spans: readonly PageRange[];
  /** Pages of the range logged this round. */
  coveredPages: ReadonlySet<number>;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();


  /**
   * How many ayat a page of *this* range holds, for saying a daily target in
   * ayat as well as in pages.
   *
   * The range's own figure when it was named in ayat, and the mushaf's average
   * otherwise. Both are averages and neither is a promise about any particular
   * page — which is why this only ever appears as a rounded aside under the
   * number the app actually counts in.
   */
  const ayahsPerPage =
    ayahs > 0 && progress.total > 0 ? ayahs / progress.total : AYAHS_PER_PAGE;
  /** New pages of the range covered today. */
  const todayPages = useMemo(() => pagesOn(firstDates, today), [firstDates, today]);
  /**
   * Whether the last fortnight has any day's reading to correct — the span the
   * "read on another day?" sheet offers. Not only today: the link used to vanish
   * at midnight, and with it the only way to fix a day of typed-in pages.
   */
  const recentReading = useMemo(() => {
    const from = addDays(today, -13);
    return firstDates.some((d) => d >= from && d <= today);
  }, [firstDates, today]);
  const router = useRouter();

  /**
   * The goal, shown from the tap rather than from the round-trip.
   *
   * The stepper writes straight to the category, and a write has to go out to
   * SQLite and come back through `useLiveQuery` before the prop changes — which
   * is long enough for a second tap to be read against the old value and lost.
   * The pending value is dropped as soon as the database agrees with it, and it
   * is tagged with the category it belongs to so switching side never shows one
   * category's goal on another's card.
   *
   * The day it starts from is carried with it. A tap sets both, and showing the
   * new number against the old day — even for the frame or two the write takes —
   * would print a debt that belongs to a goal the user has just replaced.
   */
  const [pending, setPending] = useState<{
    id: number;
    value: number;
    from: DayStr | null;
  } | null>(null);
  const mine = pending?.id === category.id ? pending : null;
  const goal = mine ? mine.value : category.dailyGoal;
  const goalFrom = mine ? mine.from : category.dailyGoalFrom;

  useEffect(() => {
    if (pending && (pending.id !== category.id || pending.value === category.dailyGoal)) {
      setPending(null);
    }
  }, [pending, category.id, category.dailyGoal]);

  /**
   * The page this category is part-way through, for a target under a page.
   *
   * Nothing else on this card can see it: a page read three lines at a time has
   * no review row until the day it is finished, so "Read today" would say
   * nothing all week to someone who read every day. See `src/lib/credit.ts`.
   */
  const { data: creditRows } = useLiveQuery(creditsQuery);
  const { part, today: linesToday, standing, unlogged, worked } = useMemo(() => {
    let held: { page: number; earned: number } | null = null;
    const worked: { date: DayStr; amount: number }[] = [];
    // What was revealed today, and what stands on pages not yet logged whole.
    let todayLines = 0;
    let stands = 0;
    let unlogged = 0;
    for (const row of creditRows ?? []) {
      if (row.categoryId !== category.id) continue;
      /*
       * Lines only count where the pages do: inside the range, on a page not
       * already logged whole. Lines revealed outside the range took pages off
       * "Pages left" that were never in it, and lines on a logged page counted
       * it twice. Reported on device, 2026-09-30.
       */
      if (!inSpans(spans, row.page) || coveredPages.has(row.page)) continue;
      // The earliest page: a credit further on is a page looked ahead at.
      if (!held || row.page < held.page) held = { page: row.page, earned: row.earned };
      stands += row.earned;
      if (row.day) worked.push({ date: row.day as DayStr, amount: row.earned });
      if (row.day === today) todayLines += row.dayLines;
      /*
       * Lines read towards a page that is not logged yet. Counted as work done
       * against the target — four days of lines is four days kept, and without
       * this the card would call the fifth morning "1 page behind".
       *
       * Only rows worked since the target was chosen: a target replaced
       * yesterday starts its own clock, and lines earned under the old one are
       * not payments against the new one. See `dailyGoalFrom`.
       */
      if (goalFrom && row.day && row.day >= goalFrom) unlogged += row.earned;
    }
    return {
      part: held,
      today: roundTarget(todayLines),
      standing: roundTarget(stands),
      unlogged: roundTarget(unlogged),
      worked,
    };
  }, [creditRows, category.id, today, goalFrom, spans, coveredPages]);

  /**
   * The pace — whole pages first covered, and the lines standing on pages not
   * logged yet. See `lines` on `observedPace`.
   */
  const pace = useMemo(() => observedPace({ firstDates, today, lines: worked }), [firstDates, today, worked]);
  /** What the dates are counted over: the range left, less the lines already in it. */
  const toRead = Math.max(0, progress.remaining - standing);

  /**
   * Lines revealed today towards pages not logged whole, in pages.
   *
   * Measured: what the reveal actually uncovered, whatever the target says a
   * day is worth. Twenty lines is twenty lines.
   */
  const earnedToday = linesToday;
  /** All of it since the target was chosen, logged or not, for what it has been paid. */
  const earnedTotal = unlogged;
  /** Work of the range was done today, so today is already spent. */
  const readToday = todayPages > 0 || earnedToday > 0;

  /** The plan's date, from the goal. Null when no goal has been named. */
  const planned = useMemo(
    () => forecastFinish({ remaining: toRead, perDay: goal, today, readToday }),
    [toRead, goal, today, readToday],
  );
  /** The date the current pace leads to. The answer when there is no goal. */
  const measured = useMemo(
    () => forecastFinish({ remaining: toRead, perDay: pace.perDay, today, readToday }),
    [toRead, pace.perDay, today, readToday],
  );

  /**
   * The weekdays it is read on, or null for every day (2026-10-24). Such a
   * category starts its range again on each of them, so a finish date — weeks
   * of pace projected forward — is a forecast for a range that will have been
   * restarted long before; the card says when it is read instead.
   */
  const weekdays = useMemo(() => parseDays(category.days), [category.days]);

  /** Whether the goal has been kept since the day it was chosen. */
  const keeping = useMemo(
    () =>
      targetKeeping({
        firstDates,
        today,
        target: goal,
        from: goalFrom,
        remaining: progress.remaining,
        earned: earnedTotal,
        earnedToday,
        weekdays,
      }),
    [firstDates, today, goal, goalFrom, progress.remaining, earnedTotal, earnedToday, weekdays],
  );

  /**
   * Choosing a number also starts its clock, every time.
   *
   * The debt is only meaningful against the goal it was run up under. Someone
   * who drops from five a day to two has decided five was too much, and greeting
   * that decision with "you are forty pages behind" would be the app arguing
   * with them — so the count starts again from today whenever the number moves.
   */
  const setGoal = (raw: number) => {
    // Two decimals of a page, so a value arrived at through lines or through a
    // stepper's division is stored as the number it was meant to be rather than
    // as a float's tail. See `roundTarget`.
    const n = roundTarget(raw);
    const from = n > 0 ? today : null;
    setPending({ id: category.id, value: n, from });
    void updateCategory(category.id, { dailyGoal: n, dailyGoalFrom: from });
  };

  /** Whether the exact-amount sheet is open. */
  const [picking, setPicking] = useState(false);

  /*
   * Finishing a range is not the end of it. Muraja'ah is the same pages again,
   * and a card that could only say "Finished" left the user with a full bar and
   * nowhere to go — the only way back was to edit the range or clear the log,
   * and one of those deletes their history.
   *
   * Nothing is deleted by the button below. The round is a watermark on the
   * review ids, so the bar and the wall start empty while every page ever read
   * stays in the history, the streaks and the heatmap.
   *
   * No plan is drawn here. A date for work that is already done, and a daily
   * amount for reaching it, are noise on the one card that should be able to
   * just say so.
   */
  if (progress.remaining === 0) {
    return (
      <Card>
        <Text style={[styles.answer, { color: t.leaf }]}>{tr('tracking.finished')}</Text>
        <Body dim>{tr('tracking.finishedBody', { count: progress.total })}</Body>
        <Button
          label={tr('tracking.startRound', { count: category.round + 1 })}
          icon="refresh-outline"
          onPress={() => void startNextRound(category.id, category.round)}
        />
        <Body dim>{tr('tracking.startRoundHint')}</Body>
      </Card>
    );
  }

  /**
   * The one date on the card, and there is never a second.
   *
   * The goal owns it whenever there is one. When the goal is being missed the
   * shortfall is stated in **pages** — "you are 12 pages behind" — and not as a
   * rival date, because a second date is the thing this card was rebuilt to
   * stop showing, and it does not stop being one just because it is smaller.
   */
  const hasGoal = goal > 0;

  /** Pages and lines said together — "15 pages 5 lines" — dropping a zero part. */
  const pagesAndLinesText = (amount: number) => {
    const { pages, lines } = pagesAndLines(amount);
    return [
      pages > 0 ? tr('common.pages', { count: pages }) : '',
      lines > 0 ? tr('common.lines', { count: lines }) : '',
    ]
      .filter(Boolean)
      .join(' ');
  };
  /** Today's whole pages and the lines revealed on top of them. */
  const readTodayText =
    todayPages > 0 || earnedToday > 0
      ? pagesAndLinesText(todayPages + earnedToday)
      : tr('plan.none');
  /** The range left, less the lines already read into it. */
  const pagesLeft =
    standing > 0
      ? pagesAndLinesText(Math.max(0, progress.remaining - standing))
      : String(progress.remaining);
  /**
   * An amount owed or ahead, in the sentence that fits it: the counted pages
   * form for whole pages, and "{amount}" — "1 page 6 lines" — when there are
   * lines in it. See `toLine` in `pace.ts` for why these are no longer whole.
   */
  const say = (
    amount: number,
    pagesKey: 'tracking.behind' | 'tracking.ahead' | 'plan.catchUp' | 'tracking.todayLeft',
    byKey: 'tracking.behindBy' | 'tracking.aheadBy' | 'plan.catchUpBy' | 'tracking.todayLeftBy',
  ) => {
    const { pages, lines } = pagesAndLines(amount);
    return lines === 0 ? tr(pagesKey, { count: pages }) : tr(byKey, { amount: pagesAndLinesText(amount) });
  };
  const finish = hasGoal ? planned : measured;
  const behind = keeping !== null && keeping.behind > 0;

  return (
    <>
      <SectionHeader>{hasGoal ? tr('plan.heading') : tr('plan.headingForecast')}</SectionHeader>
      <Card>
        <View style={styles.rows}>
          {hasGoal ? (
            <Row label={tr('plan.dailyGoal')} value={targetLabel(goal, tr)} />
          ) : null}
          {/* Bare. The label is already "Pages left"; "105 pages" says it twice. */}
          <Row label={tr('plan.pagesLeft')} value={pagesLeft} />
          {/* Lines count here as well as pages. A target of three lines a day is
              kept by reading three lines, and this row saying "—" on the evening
              of a day that was read is the app losing the user's work in front
              of them. See `earnedToday`. */}
          <Row
            label={tr('plan.readToday')}
            value={readTodayText}
            dim={todayPages === 0 && earnedToday === 0}
          />
          {/* Pages logged as a day's reading may have been read long before —
              a month written down in one sitting. This is the way to say so
              afterwards, for any day of the last fortnight. See
              `app/earlier.tsx`. */}
          {recentReading ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => router.push(`/earlier?category=${category.id}`)}
              style={({ pressed }) => [styles.earlierLink, pressed && { opacity: 0.6 }]}>
              <Text style={[styles.earlierText, { color: t.leaf }]}>{tr('earlier.link')}</Text>
            </Pressable>
          ) : null}
          {standing > 0 ? (
            <Row label={tr('plan.linesRead')} value={pagesAndLinesText(standing)} />
          ) : null}
          {/* Only when there is no goal, where it is the working behind the
              date. Beside a goal it was a second rate inviting comparison with
              the first, which is the argument this card exists to end. */}
          {!hasGoal && !weekdays ? (
            <Row
              label={tr('plan.dailyAverage')}
              value={
                pace.perDay > 0
                  ? // Through the same plural entry as every other row, so the
                    // column reads in one unit. The label says "daily"; the
                    // value must not repeat it.
                    tr('common.pages', { count: Number(formatPerDay(pace.perDay)) })
                  : tr('plan.none')
              }
              dim
            />
          ) : null}
        </View>

        {weekdays ? (
          <Body dim>
            {tr('editor.daysHint', {
              days: weekdays.map((d) => tr(`day.long.${d}` as 'day.long.5')).join(tr('range.listSeparator')),
            })}
          </Body>
        ) : finish ? (
          <>
            <Text style={[styles.finishLabel, { color: t.textDim }]}>{tr('plan.finish')}</Text>
            <Text style={[styles.answer, { color: hasGoal ? t.text : t.leaf }]}>
              {formatDay(finish.finish, lang)}
            </Text>
          </>
        ) : (
          <>
            <Text style={[styles.answer, { color: t.textDim }]}>{tr('tracking.notYet')}</Text>
            <Body dim>
              {pace.pages === 0 && firstDates.length > 0
                ? tr('tracking.noRecentPace', { days: PACE_WINDOW_DAYS })
                : tr('tracking.noPaceYet')}
            </Body>
          </>
        )}

        {keeping ? (
          <>
            <Text style={[styles.standing, { color: behind ? t.ember : t.leaf }]}>
              {behind
                ? say(keeping.behind, 'tracking.behind', 'tracking.behindBy')
                : keeping.ahead > 0
                  ? say(keeping.ahead, 'tracking.ahead', 'tracking.aheadBy')
                  : tr('tracking.onTrack')}
            </Text>
            {/* What to read today. Behind, that is the number that clears the
                debt — `catchUp`, today's own pages plus everything owed — not
                today's alone, because someone told they are twelve behind and
                then asked for two has been given a figure that does not answer
                the sentence above it. */}
            {/* Both figures are capped by what the range has left — see
                `todayLeft`. Ten pages from the end, a twenty-a-day target asks
                for ten, because ten is all there is. */}
            {/* Under a page a day the same two sentences are said in lines:
                "read 0.2 more pages today" is a decimal nobody can go and read,
                which is the objection `targetLabel` exists to answer. */}
            <Body dim>
              {behind
                ? earnsByLine(goal)
                  ? tr('plan.catchUpLines', { count: linesOf(keeping.catchUp) })
                  : say(keeping.catchUp, 'plan.catchUp', 'plan.catchUpBy')
                : keeping.todayLeft > 0
                  ? earnsByLine(goal)
                    ? tr('tracking.todayLeftLines', { count: linesOf(keeping.todayLeft) })
                    : say(keeping.todayLeft, 'tracking.todayLeft', 'tracking.todayLeftBy')
                  : earnsByLine(goal)
                    ? tr('tracking.todayDoneLines')
                    : tr('tracking.todayDone', { count: keeping.todayDone })}
            </Body>
          </>
        ) : null}

        {/* The page being worked, and how much of it is earned. The bar and the
            counts cannot show it — it is not a page read yet — so this line is
            the only place a week on one page is visible. */}
        {part ? (
          <Body dim>
            {tr('today.linesOnPage', {
              page: part.page,
              done: linesOf(part.earned),
              total: LINES_PER_PAGE,
            })}
          </Body>
        ) : null}

        {/*
          Why the number asked for is smaller than the goal.
          
          The card prints the goal on one line and what to read today on
          another, and where the range is nearly done those two disagree on
          purpose — `todayLeft` is capped by what is left, because a forty-a-day
          goal cannot ask for pages that do not exist. Said out loud, or the two
          lines read as the app contradicting itself. Reported on device.
        */}
        {hasGoal && goal > progress.remaining ? (
          <Body dim>{tr('plan.goalOverRange', { count: progress.remaining })}</Body>
        ) : null}

        {/* Where the date came from, and what would change it. One line each. */}
        <Body dim>{hasGoal ? tr('plan.autoNote') : tr('plan.measuredNote')}</Body>
        {!hasGoal ? <Body dim>{tr('plan.setGoalNote')}</Body> : null}
      </Card>

      {/* Setting the number is a separate job from reading the plan, so it sits
          below it rather than between the reader and their date. */}
      <Card>
        <Label tone={t.text}>{tr('plan.setGoal')}</Label>
        <View style={styles.chips}>
          <Chip label={tr('tracking.noTarget')} selected={goal === 0} onPress={() => setGoal(0)} />
          {TARGETS.filter((n) => n <= progress.total).map((n) => (
            <Chip
              key={n}
              label={tr('tracking.perDayChip', { count: n })}
              selected={goal === n}
              onPress={() => setGoal(n)}
            />
          ))}
        </View>
        <Stepper
          label={tr('tracking.pagesADay')}
          hint={tr('tracking.pagesInRange', { count: progress.total })}
          value={goal}
          onChange={setGoal}
          min={0}
          max={Math.max(1, progress.total)}
          /*
            Half pages while the target is a whole or half one, single lines
            once it is neither.

            The stepper snaps to its own grid — deliberately, so an old value
            lands back on it — and a target of two lines typed in the sheet
            would have been rounded away to nothing by the first tap. The grid
            follows the number instead: whoever set a target in lines gets to
            nudge it in lines.
          */
          step={Number.isInteger(goal * 2) ? TARGET_STEP : LINE}
        />
        {/* The way out of the grid altogether. */}
        <Button
          label={tr('target.setExactly')}
          variant="ghost"
          icon="keypad-outline"
          onPress={() => setPicking(true)}
        />
        <TargetPicker
          visible={picking}
          value={goal}
          max={Math.max(1, progress.total)}
          onClose={() => setPicking(false)}
          onSave={setGoal}
        />
        {/* What that rate is in ayat, for anyone who counts their day that way.
            An approximation and labelled as one: the app records pages, so a
            target in ayat can only ever be this range's own ayat-per-page
            average read backwards. */}
        {hasGoal && ayahsPerPage > 0 ? (
          <Body dim>
            {tr('plan.goalInAyahs', { count: Math.max(1, Math.round(goal * ayahsPerPage)) })}
          </Body>
        ) : null}
      </Card>
    </>
  );
}

/**
 * One labelled figure: name on the left, number on the right.
 *
 * The card is read by scanning down the right-hand column, which is why the
 * values are mono and the labels are not — the numbers line up under each other
 * whatever their width, and the eye can compare the goal with the average
 * without reading either label twice.
 */
function Row({ label, value, dim }: { label: string; value: string; dim?: boolean }) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, { color: t.textDim }, dir]}>{label}</Text>
      <Text style={[styles.rowValue, { color: dim ? t.textDim : t.text }]}>{value}</Text>
    </View>
  );
}


/**
 * A date as a person reads it. `2026-09-19` is what the arithmetic produces;
 * "Sat 19 Sep" is what belongs on the line you are reading. The year is dropped
 * unless the date is not in this one — at a page a week the whole mushaf takes
 * eleven years, and "Sat 19 Sep" would be a badly misleading way to say 2037.
 */
function formatDay(day: DayStr, lang: Lang): string {
  const d = parseDay(day);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(localeTag(lang), {
    weekday: sameYear ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
  });
}

/** One key under the boxes: a small box drawn the way the board draws it. */
function LegendItem({
  fill,
  border,
  dot,
  part,
  label,
}: {
  fill: string;
  /** Ringed, as a page read outside the range is on the board. */
  border?: string;
  dot?: string;
  /** Drawn as the board draws a part-read page: filled from the top. */
  part?: { share: number; fill: string };
  label: string;
}) {
  const t = useTheme();
  return (
    <View style={styles.legendItem}>
      <View
        style={[
          styles.legendBox,
          { backgroundColor: fill, borderColor: border ?? t.tileEmptyLine },
          border ? { borderWidth: 2 } : null,
        ]}>
        {part ? (
          <View style={[styles.legendPart, { height: `${part.share * 100}%`, backgroundColor: part.fill }]} />
        ) : null}
        {dot ? <View style={[styles.legendDot, { backgroundColor: dot }]} /> : null}
      </View>
      <Text style={[styles.legendText, { color: t.textDim }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  earlierLink: { alignSelf: 'flex-end' },
  earlierText: { fontSize: font.sm, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  catSwitch: { marginTop: space.md },
  orbit: { marginTop: space.md, marginBottom: space.md },
  orbitName: { ...display.eyebrow, maxWidth: 130, textAlign: 'center' },
  orbitFigure: { fontSize: 44, ...display.figure, letterSpacing: -1.5, lineHeight: 50 },
  orbitSub: { fontSize: font.xs },
  empty: { gap: space.lg, alignItems: 'flex-start', marginTop: space.lg },
  range: { fontSize: font.xl, ...display.figure },
  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  count: { fontSize: font.md, fontWeight: '700', fontFamily: fonts.mono },
  countDim: { fontSize: font.sm, fontFamily: fonts.mono },
  /** The one number this screen exists to produce, sized to say so. */
  answer: { fontSize: font.xxl, ...display.figure, letterSpacing: -0.5 },
  /** What the date under it is. Small, because the date says the rest. */
  finishLabel: { fontSize: font.xs, ...display.eyebrow, marginTop: space.sm },
  rows: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md },
  rowLabel: { fontSize: font.sm, flexShrink: 1 },
  rowValue: { fontSize: font.md, fontWeight: '700', fontFamily: fonts.mono },
  /** Behind or ahead: below the date, above everything explaining it. */
  standing: { fontSize: font.md, fontWeight: '700' },
  caveat: { fontSize: font.xs, fontFamily: fonts.mono },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  legendBox: {
    width: 12,
    height: 18,
    borderRadius: 3,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  legendDot: { width: 5, height: 5, borderRadius: 3 },
  legendPart: { position: 'absolute', top: 0, left: 0, right: 0 },
  legendText: { fontSize: font.xs },
  shareRow: { gap: space.xs, marginTop: space.sm },
  weakList: { gap: space.xs },
  weakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
  },
  weakDot: { width: 10, height: 14, borderRadius: 2 },
  weakPage: { flex: 1, fontSize: font.sm, fontWeight: '600' },
  weakWhen: { fontSize: font.xs, flexShrink: 1 },
  slipLines: { fontSize: font.xs, flexShrink: 1, fontVariant: ['tabular-nums'] },
  wallModes: { flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' },
  rampLegend: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  rampStop: { flex: 1, height: 8, borderRadius: 2 },
  rampLabel: { fontSize: font.xs },
  pressed: { opacity: 0.6 },
});
