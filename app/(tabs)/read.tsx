import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, BackHandler, FlatList, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/ui/AppText';
import { coveredPagesQuery } from '@/db/bookmark';
import {
  activeCategoriesQuery,
  allRangesQuery,
  rangesByCategory,
  startNextRound,
} from '@/db/categories';
import { linesOnPage, recordLinesRecited } from '@/db/credit';
import {
  addSeconds,
  markSlip as markSlipInDb,
  rateReview,
  rateReviews,
  recordTasmee as recordTasmeeInDb,
  removeSlip,
} from '@/db/marks';
import { recordDwell, undoPageRead, type ReadReceipt } from '@/db/reading';
import { queueReminderSync } from '@/db/reminders';
import { type Category } from '@/db/schema';
import { SETTING_LAST_READ_PAGE, SETTING_READER_DARK } from '@/db/seed';
import { putSetting, settingsQuery } from '@/db/settings';

import {
  firstUnread,
  inSpans,
  nextSpanStart,
  resumePageOf,
  resumePoint,
  spanEndBefore,
  spansProgress,
  type PageRange,
  type ResumePoint,
} from '@/lib/bookmark';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import { fillPageWidth, fillScreen, fitSpread, isLandscape, sizeClassOf, toolbarMetrics } from '@/lib/layout';
import { useReaderOrientation } from '@/lib/useReaderOrientation';
import { TOTAL_PAGES, pageLabel } from '@/lib/mushaf';
import { clampPage, pageOfAyah, readerHeading } from '@/lib/mushafNav';
import { spansOf } from '@/lib/range';
import { indexOfPage, pageOfIndex, pagesInSlotOf, slotCount } from '@/lib/mushafSpread';
import { earnsByLine, linesOf } from '@/lib/credit';
import { LINES_PER_PAGE } from '@/lib/target';
import { DWELL_TICK_MS, tickDwell, type Dwell } from '@/lib/dwell';
import {
  TASMEE_LINES,
  coverTop,
  hideLast,
  lineBand,
  isFinished as tasmeeFinished,
  markSlip as markTasmeeSlip,
  unmarkSlip as unmarkTasmeeSlip,
  reveal as revealLine,
  startTasmee,
  coverOn,
  totalSlips,
  type TasmeeState,
} from '@/lib/tasmee';
import { type Rating } from '@/lib/srs';
import { DWELL_MS_PER_PAGE, RATE_MS, UNDO_MS, pageToFollow, pagesOnScreen } from '@/lib/reading';
import { MUSHAF_AVAILABLE_PAGES } from '@/mushaf/pages.gen';
import { useToday } from '@/state/devClock';
import { useFeature } from '@/state/featurePrefs';
import { useT } from '@/state/langPrefs';
import { DIM_LEVELS, dimOpacity, isDualPage, useReaderPrefs } from '@/state/readerPrefs';
import { useThemePrefs } from '@/state/themePrefs';
import { font, fonts, radius, space, useAppDark, useTheme, type Theme } from '@/theme';
import { CategoryPicker } from '@/ui/CategoryPicker';
import { Body, Button, Chip, IconButton, nameStyle } from '@/ui/kit';
import { MushafPage, PAGE_STRETCH, TAJWID_KEY_CROP, pageAspect } from '@/ui/MushafPage';
import { MushafIndex } from '@/ui/MushafIndex';
import { CURL_SUPPORTED, PageCurl, SPINE_W } from '@/ui/PageCurl';
import { TranslationPanel } from '@/ui/TranslationPanel';
import { AyahPopup } from '@/ui/AyahPopup';
import { ayahAt, lineAt, wordAt } from '@/mushaf/ayahAt';
import { IS_PUBLIC_EDITION, READER_GROUND, SPINE_LINE } from '@/mushaf/edition';
import { parseRef, type AyahRef } from '@/quran/text';
import { ZoomPan } from '@/ui/ZoomPan';

/** How long the "recorded" confirmation stays up. */
const FLASH_MS = 1800;

/**
 * The longest single visit to a page that counts as reading it.
 *
 * Twenty minutes is far beyond any real page and far short of an afternoon. A
 * reader left open on a desk is the case this exists for; the focus and
 * foreground guards catch a phone in a pocket, but not a phone lying face up.
 */
const MAX_VISIT_SECONDS = 20 * 60;

/**
 * How long the controls stay up before getting out of the way. Long enough to
 * reach for a button, short enough that reading is the default state.
 */
const AUTO_HIDE_MS = 4000;

/**
 * The mushaf itself — 604 bundled tajwid pages, turned right-to-left the way the
 * print is, one page at a time or as a two-page spread.
 *
 * The list holds pages in reverse (page 604 at index 0) rather than using
 * FlatList's `inverted`, and does not set `removeClippedSubviews`. Both are
 * deliberate: together they were what left pages blank until the app was
 * backgrounded and brought back. See src/lib/mushafSpread.ts for the arithmetic.
 */
export default function ReadScreen() {
  const t = useTheme();
  const appDark = useAppDark();
  const tr = useT();
  const router = useRouter();
  const today = useToday();
  const params = useLocalSearchParams<{ page?: string; category?: string; ayah?: string; from?: string }>();
  const prefs = useReaderPrefs();
  // `updatedAt`, not the rows, for the same reason spelled out below for
  // settings: `data` starts as `[]` and never `undefined`, so `!categories` is
  // false on the very first render and every guard written that way waves the
  // reader through before the categories exist. That is what sent a tapped
  // category to the last global page instead of its own bookmark, and what left
  // the reader recording into nothing.
  const { data: categories, updatedAt: categoriesLoadedAt } =
    useLiveQuery(activeCategoriesQuery);
  // Only for where to open a category that has never been read — see
  // `wantedPage`. Cheap: a handful of rows, one subscription. Gated on
  // `updatedAt` for exactly the reason above: an empty `data` is what this query
  // returns both before it has run and for a category tracking the whole
  // mushaf, and reading the first as the second would open a ranged category at
  // page 1 instead of at the start of its range.
  const { data: rangeRows, updatedAt: rangesLoadedAt } = useLiveQuery(allRangesQuery);
  /**
   * Every page every category has covered, with the newest review id on it.
   *
   * The reader used to know only the bookmark, which is the furthest page
   * reached and says nothing about the pages passed over on the way. That is
   * what this adds: which pages of the range are still missing, so resuming can
   * land on one and finishing the last of them can be noticed as it happens.
   *
   * One whole-table group-by, capped at 604 rows, and the same query Today
   * draws its cards from — see `coveredPagesQuery`. Gated on `updatedAt` for
   * the reason spelled out above: an empty `data` is both "no pages yet" and
   * "not loaded", and reading the second as the first would announce a finished
   * range as unstarted.
   */
  const { data: coveredRows, updatedAt: coveredLoadedAt } = useLiveQuery(coveredPagesQuery);
  /**
   * Whether a tapped category can be acted on yet.
   *
   * All three, because the param is consumed exactly once: the row says which
   * category, the ranges say what it covers, and the pages say which of them it
   * has been through. Answering with any of the three missing means clearing the
   * param and then discovering where the reader should have opened, which is a
   * page the user then has to find for themselves.
   */
  const categoriesLoaded =
    categoriesLoadedAt !== undefined &&
    rangesLoadedAt !== undefined &&
    coveredLoadedAt !== undefined;
  // The raw query rather than useSettings(), because "no saved page yet" and
  // "settings haven't loaded yet" have to be told apart: the first means open at
  // page 1, the second means wait rather than overwrite where you left off.
  //
  // `updatedAt` is the only honest "has it loaded" signal. `data` starts as `[]`
  // for a plain select, never `undefined` — so testing the rows for undefined
  // read as "loaded, and empty" on the very first render and opened at page 1
  // before the saved row arrived. That is what stopped the reader resuming.
  const { data: settingRows, updatedAt: settingsLoadedAt } = useLiveQuery(settingsQuery);

  const listRef = useRef<FlatList<number>>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  /**
   * Measured heights of the floating bars, for the one case where the page has
   * to get out from under them — see `pagerInset`.
   *
   * Measured rather than guessed because they are not fixed: the captions come
   * and go with the screen class, the safe-area inset varies by phone, and the
   * tasmee' button row wraps to two in Urdu. A constant here would be right on
   * one device and clip the page on the next.
   */
  const [barH, setBarH] = useState({ top: 0, tasmee: 0, bottom: 0 });
  const [page, setPage] = useState<number | null>(null);
  const [indexOpen, setIndexOpen] = useState(false);
  // The translation panel, and whether it has been pulled up to take most of the screen.
  const translationOn = useFeature('translation');
  const [trOpen, setTrOpen] = useState(false);
  /** The ayah a long press or double tap on the page opened, or null. */
  const [popAyah, setPopAyah] = useState<AyahRef | null>(null);
  /*
   * An ayah sent from Search: `?page=` above opens its page, this opens its
   * popup, so the result lands on the ayah and not only near it.
   */
  useEffect(() => {
    if (!params.ayah) return;
    const ref = parseRef(params.ayah);
    if (ref) setPopAyah(ref);
    router.setParams({ ayah: '' });
  }, [params.ayah, router]);
  const [trTall, setTrTall] = useState(false);
  // A pinched-in page owns the finger: paging is switched off so a drag moves
  // the page rather than turning it. Reset by the page itself on zoom out.
  const [zoomed, setZoomed] = useState(false);

  // Which category the pages you read get filed under, and the acknowledgement
  // shown when one lands. Null until settings load, so nothing is recorded
  // against a guess.
  const [recordingId, setRecordingId] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [flash, setFlash] = useState<{
    text: string;
    fresh: boolean;
    /** Present while the pill is still offering to take this log back. */
    receipt: ReadReceipt | null;
    /**
     * Whether this pill may also ask how the page went.
     *
     * Set only for a pill announcing pages that were *just logged*, so the
     * question is never put over a notice about leaving the range or a page that
     * was already recorded this morning. Off entirely unless the user has asked
     * for it — see the `rating` feature.
     */
    rate?: boolean;
    /**
     * The slip just marked, while the pill still offers to take it back. A
     * mis-tap on a button that sits next to Log is a real thing, and a mark you
     * cannot remove is a mark you stop making. `line` is set for a slip marked
     * with the page covered, so Undo can take it off the cover's tally too.
     */
    slipOn?: { id: number; page: number; line: number | null } | null;
    /**
     * A page this pill offers to go to — the next stretch the category tracks,
     * or a page of the range still unread. The pill says what happened; this is
     * the one thing to do about it.
     */
    jump?: { page: number; label: string } | null;
  } | null>(null);

  /**
   * The round that has just been completed, and the sheet that says so.
   *
   * A pill is not enough for this one. Finishing a range is the one moment in
   * the app worth interrupting for — it is also the moment the user has to
   * decide something, because reading on without starting the next round
   * records nothing new — and a confirmation that fades after six seconds is
   * exactly how that decision got missed.
   */
  const [roundDone, setRoundDone] = useState<{
    categoryId: number;
    name: string;
    round: number;
    total: number;
  } | null>(null);

  /** So the sheet appears once per round rather than on every repaint. */
  const announcedRound = useRef<string | null>(null);

  /** The four extras that touch this screen, each with its own switch. */
  const hideKey = useFeature('hideKey');
  const canRate = useFeature('rating');
  const canSlip = useFeature('mistakes');
  const canTasmee = useFeature('tasmee');
  const canTime = useFeature('timing');

  /**
   * Whether the mushaf is being recited from memory at all.
   *
   * **Reciting is a mode, not one page's worth of state.** It used to be only
   * the latter, and turning the page ended it: you finished a page, swiped, and
   * found the next one lying open with the cover gone and the bar replaced by
   * the ordinary chrome — so every page cost a trip back up to the Recite
   * button before the first line could be revealed. Reported on device — *"when
   * i do page next the revel cuts off and i have to do reveal button second
   * time"*. Nobody recites one page. The mode stays on until it is switched
   * off, and the cover follows the reader from page to page.
   */
  const [reciting, setReciting] = useState(false);
  /**
   * The page being recited from memory, or null when nothing is covered.
   *
   * One page at a time, deliberately, even in a spread: tasmee' is of a page,
   * and a cover over both leaves would hide a page nobody was asked about. The
   * effect below is what keeps this pointed at whatever is on screen while
   * `reciting` is on.
   */
  const [tasmee, setTasmee] = useState<TasmeeState | null>(null);
  /**
   * The scroller holding the page being recited, so the cover can be followed
   * down it.
   *
   * Filling the width makes a page taller than the phone, and the lines a
   * tasmee' ends on are the ones off the bottom of it. Only the recited page
   * ever needs scrolling from here, and there is only ever one, so one ref is
   * enough — `renderItem` claims it for whichever cell holds that page.
   */
  const recitedScroll = useRef<ScrollView | null>(null);
  /**
   * Pages this session left part-recited, so a page turn does not round them up.
   *
   * See `measured` on `RecordReadInput`: turning over settles a page the app
   * only guessed at, and these are pages it counted. Held in the screen rather
   * than the database because it is a statement about what just happened in
   * front of the user, and cleared when the category or the day changes, since
   * a credit belongs to one of each.
   */
  const recited = useRef(new Set<number>());
  /**
   * The page a recitation has just finished and filed, and the verdict on it.
   *
   * The page is logged the moment its fifteenth line is uncovered; this holds
   * the row so the bar can ask how it went *afterwards*, with the whole page
   * still on screen. It used to be a sheet asked first, which hid the last line
   * under it and — when declined — left fifteen recited lines as credit rather
   * than a page. Reported on device: *"it should reveal first then ask … even
   * if I read 15 lines by revealing it didn't log the full page."*
   */
  const [filed, setFiled] = useState<{
    page: number;
    reviewId: number;
    rating: Rating | null;
  } | null>(null);
  /**
   * The same thing, where the dwell can see it without depending on it.
   *
   * The dwell's tick is torn down and rebuilt on every dependency change, and
   * `tasmee` changes identity on every revealed line — so depending on it
   * directly would restart the fifteen seconds fifteen times a page. All the
   * timer needs to know is whether a recitation is in progress, which is what
   * this answers.
   */
  const tasmeeRef = useRef<TasmeeState | null>(null);
  useEffect(() => {
    tasmeeRef.current = tasmee;
  }, [tasmee]);
  /**
   * Whether the reveal mode is on, where the dwell can see it — see `reciting`.
   *
   * While it is, the clock records nothing: the cover is the record. A page is
   * logged when its last line is revealed and the done sheet answered, and a
   * page left part-way is the lines revealed on it. Reported on device: *"when
   * i am logging by revealing why after 15 seconds the page logged"* — five
   * lines in, with a target of forty pages, the dwell had logged the page whole.
   */
  const recitingRef = useRef(false);
  useEffect(() => {
    recitingRef.current = reciting;
  }, [reciting]);

  /**
   * The slips marked on the covered page, by line, so putting a line back
   * under the cover can take its slips back out of the database too — the
   * cover's own tally already drops them (see `hideLast`). Reset with the page.
   */
  const coverSlips = useRef<{ page: number; ids: Map<number, number[]> } | null>(null);

  /**
   * The two open leaves, when a slip has to be told which one it was on.
   *
   * Only ever set in a spread. Upright there is one page on screen and the
   * question has one answer, so the button marks it and says nothing — asking
   * would be the app pretending not to know something it does know.
   */
  const [slipChoice, setSlipChoice] = useState<number[] | null>(null);

  /**
   * Whether the user has already been told they are off the range.
   *
   * Once per excursion, not once per page: cleared the moment a page the
   * category tracks comes back on screen, so wandering off says so once and
   * coming back arms it again.
   */
  const announcedOutside = useRef(false);

  /**
   * Pages the user has undone this session, as `category:date:page`.
   *
   * Without it an undo does not stick: the dwell effect restarts on any of its
   * dependencies changing — coming back to the tab, returning from the
   * background, turning the phone sideways — and by then the duplicate check has
   * nothing to find, so the page records itself again. From the user's side the
   * page they just removed comes back on its own.
   *
   * A ref rather than a column: a tombstone in the database would make every
   * count in the app filter around it forever. Keyed by date so it lapses at
   * midnight, and held in the screen so a fresh launch is a fresh intent.
   *
   * **Scoped to the page, not to the session.** Nothing used to remove from this
   * set, which made an undo permanent: the page was filtered out of every later
   * dwell, and in single-page mode `pages` came back empty and the effect bailed
   * before the timer existed — no write, no pill, no explanation. Undoing a
   * spread silently killed both leaves. The pruning effect below is what limits
   * it to what it was always for: surviving the re-runs that happen while you
   * sit on the same page.
   */
  const undone = useRef(new Set<string>());

  /**
   * Pages this visit has already dealt with, as `category:date:page`.
   *
   * The dwell used to fire once and be done, because the timer covered the whole
   * screen; now it runs on a tick and has to remember which leaves it has
   * already put through, or the same page would record itself every fifteen
   * seconds for as long as it is left open. Pruned beside `undone` when the page
   * leaves the screen, so coming back to a spread is a fresh visit.
   */
  const handled = useRef(new Set<string>());

  /**
   * The page currently earning its fifteen seconds, and how many it has.
   *
   * A ref, so the count survives the dwell effect being torn down and rebuilt —
   * which is exactly what happens when the phone is turned. That is the whole
   * point: rotating between one page and a spread is a change of how you are
   * holding the mushaf, not a change of what you are reading, and it used to
   * cost you the wait. What still restarts it is moving to a different page,
   * which is what makes flicking through record nothing.
   */
  const dwell = useRef<Dwell>(null);

  /**
   * Whether this reader has already mentioned that it is not recording.
   *
   * Once. A reminder that repeats every page is a nag, and free reading is a
   * legitimate thing to be doing — the chip stays in the bottom bar for as long
   * as the answer is wanted.
   */
  const offeredCategory = useRef(false);

  // The app decides: one page upright, a spread held sideways, and the toolbar
  // sized for the screen it is actually on. `pageMode` overrides only if the user
  // has said so explicitly.
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const landscape = isLandscape(win.width, win.height);

  // The mushaf is the one screen allowed to turn sideways; everything else in
  // the app is pinned upright by the manifest. Which way round it sits is the
  // phone's business except in Locked — see the hook.
  useReaderOrientation(prefs.pageMode);
  const size = sizeClassOf(win.width);
  const metrics = toolbarMetrics(size);
  const dual = isDualPage(prefs.pageMode, landscape);

  // Stable identity: rebuilding this array every render would make FlatList
  // treat the data as new and re-render every mounted cell.
  const slots = useMemo(
    () => Array.from({ length: slotCount(dual) }, (_, i) => i),
    [dual],
  );

  // Written the moment the page settles, never deferred. This used to sit behind
  // a 700ms debounce, which lost your place whenever you closed the app right
  // after a swipe — Back exits from a tab root, and the pending timer died with
  // the JS thread. The debounce was guarding nothing anyway: `onMomentumScrollEnd`
  // fires once when a flick comes to rest, not once per page crossed.
  const persist = useCallback((next: number) => {
    void putSetting(SETTING_LAST_READ_PAGE, String(next));
  }, []);

  /** Turn to a page, and remember it. Defined here because the pills use it. */
  const goTo = useCallback(
    (next: number) => {
      setPage(next);
      persist(next);
      listRef.current?.scrollToIndex({ index: indexOfPage(next, dual), animated: false });
    },
    [dual, persist],
  );

  /**
   * The pages a category has covered **this round**, out of the whole-table
   * query above. A round is a watermark on the review ids, so a page belongs to
   * this one when its newest row is above the mark — see `coveredPagesQuery`.
   */
  const coveredFor = useCallback(
    (category: Category) => {
      const pages = new Set<number>();
      for (const row of coveredRows ?? []) {
        if (row.categoryId === category.id && row.latestId > category.roundFrom) pages.add(row.page);
      }
      return pages;
    },
    [coveredRows],
  );

  // Where to open. A ?page= param wins (a card or tile sent us somewhere
  // specific); otherwise resume where reading stopped. Resolved once, because
  // after that the list itself is the source of truth.
  const savedPage = settingRows?.find((r) => r.key === SETTING_LAST_READ_PAGE)?.value;
  const paramPage = params.page ? clampPage(Number(params.page)) : null;
  const paramCategory = params.category ? Number(params.category) : null;

  // Tapping a category on Today says two things at once: record into this, and
  // open where it left off. The second needs the category row, so it stays null
  // until the live query lands rather than opening somewhere else first.
  const paramTarget = useMemo(
    () => (paramCategory === null ? null : categories?.find((c) => c.id === paramCategory)) ?? null,
    [paramCategory, categories],
  );
  /**
   * Where a tapped category opens, and why.
   *
   * **The first page of the range it has not been through**, which is not the
   * same as the page after the bookmark. Skip a page and carry on and the
   * bookmark walks away from it forever; the log knows better, so `resumePoint`
   * is asked instead — see it for the four answers and what each means. A
   * `?page=` param outranks all of it: something sent the reader somewhere
   * specific.
   */
  const wanted = useMemo<ResumePoint | null>(() => {
    if (paramPage !== null) return { page: paramPage, reason: 'continue' };
    if (!paramTarget) return null;
    // The ranges and the pages are both needed — resuming walks past the end of
    // one stretch into the next, a category with nothing read yet opens at the
    // top of the first, and a gap behind the bookmark can only be seen in the
    // log — so wait for both rather than falling to page 1, because an unloaded
    // query and a category that tracks the whole mushaf both look like no rows.
    // Null holds the effect below off for a frame.
    if (rangesLoadedAt === undefined || coveredLoadedAt === undefined) return null;
    const ranges = rangesByCategory(rangeRows).get(paramTarget.id) ?? [];
    const point = resumePoint(paramTarget, spansOf(ranges), coveredFor(paramTarget));
    return { page: clampPage(point.page), reason: point.reason };
  }, [paramPage, paramTarget, rangeRows, rangesLoadedAt, coveredLoadedAt, coveredFor]);
  const wantedPage = wanted?.page ?? null;

  /**
   * Which category reading is filed under — **whichever one you came in
   * through, and nothing at all if you came in through the tab.**
   *
   * There is no state to set up here, and that is the point. `recordingId`
   * starts null on every fresh reader and is written by exactly two things: a
   * `?category=` param, which is a category card on Today being tapped, and the
   * chip at the bottom of this screen.
   *
   * It used to be remembered across launches in a settings row, so that opening
   * Read directly carried on filing pages where the last session did. That is
   * the bug the user hit: they went straight to the mushaf to read Surah Kahf,
   * having tapped nothing, and the pages were filed under Sabaq — because Sabaq
   * was what they had read the day before. Nothing on the way in said so, and a
   * wrong entry is worse than a missing one: the missing one is obvious, the
   * wrong one quietly rewrites the record and drags that category's bookmark to
   * a page it was never revised on.
   *
   * The same reasoning already killed an older fallback to "the first active
   * category". A remembered one is the same mistake with a better excuse: both
   * answer "where am I reading" with something that is not evidence.
   *
   * So opening the mushaf on its own is **free reading** — no recording, no
   * question asked, nothing written. Tracking is something you opt into, from
   * Today or from the chip, and both of those are a deliberate tap. The dwell
   * effect below makes the untracked state audible once, so free reading is
   * never mistaken for tracked reading that silently failed.
   */

  useEffect(() => {
    if (page !== null) return;
    if (wantedPage !== null) setPage(wantedPage);
    // A category jump is on its way — waiting avoids opening at the saved page
    // and then lurching to the bookmark a frame later.
    // The ranges and the logged pages have to land too: with only the category
    // in, this opened at the last page looked at instead of the unread one.
    else if (paramCategory !== null && (!categoriesLoaded || paramTarget)) return;
    else if (settingsLoadedAt === undefined) return; // still loading — do not guess
    else if (savedPage !== undefined) setPage(clampPage(Number(savedPage)));
    else setPage(1);
  }, [page, wantedPage, paramCategory, paramTarget, categoriesLoaded, savedPage, settingsLoadedAt]);

  // A later ?page= or ?category= (tapping a card while the tab is already
  // mounted) is a fresh instruction, so honour it by scrolling — then clear it.
  // Clearing is the point: a param that lingers in the route matches again on
  // every later render, and would drag the reader back to it every time you
  // swiped away.
  useEffect(() => {
    if (paramPage === null && paramCategory === null) return;
    // Don't consume a category param before its row exists to act on. Returning
    // here is the whole point: everything below, including clearing the param,
    // counts as having acted on it, and a param cleared on the way past is a
    // param lost — nothing later can recover it.
    if (paramCategory !== null && !categoriesLoaded) return;
    // Nor before its ranges and logged pages do. The category usually lands
    // first, and going on then cleared the param with nowhere yet to go, so
    // "Continue" sometimes opened on an old page.
    if (paramTarget && wanted === null) return;

    // Arriving through a category is the whole of the instruction to record into
    // it. Nothing is persisted: see the note on `recordingId` above.
    if (paramTarget) setRecordingId(paramTarget.id);
    /*
      Landing behind the bookmark is explained, never silent.

      The card on Today says "you got to 2:141" and the reader has just opened
      two hundred pages earlier, because that is the first page of the range
      that was never read. Without a word that reads as the app losing the
      user's place. The pill says which page it is, and offers the way back to
      where they had got to for anyone who meant to carry on from there.
    */
    if (paramTarget && wanted?.reason === 'gap') {
      const ahead = resumePageOf(paramTarget, spansOf(rangesByCategory(rangeRows).get(paramTarget.id) ?? []));
      setFlash({
        text: tr('read.gapResume', { page: wanted.page, name: paramTarget.name }),
        fresh: false,
        receipt: null,
        jump:
          ahead === null || ahead === wanted.page
            ? null
            : { page: ahead, label: tr('read.furthest') },
      });
    }
    if (wantedPage !== null && page !== null && wantedPage !== page) {
      setPage(wantedPage);
      persist(wantedPage);
      listRef.current?.scrollToIndex({ index: indexOfPage(wantedPage, dual), animated: false });
    }
    router.setParams({ page: '', category: '' });
  }, [
    paramPage,
    paramCategory,
    paramTarget,
    wanted,
    wantedPage,
    page,
    dual,
    rangeRows,
    categoriesLoaded,
    persist,
    router,
    tr,
  ]);

  const recording = useMemo(
    () => categories?.find((c) => c.id === recordingId) ?? null,
    [categories, recordingId],
  );

  /**
   * Whether lines are a unit this category can record at all.
   *
   * A target under a page is the one setting where part of a page is a thing
   * the app can hold — see `src/lib/credit.ts`. Everywhere else the smallest
   * unit is the page, and a recitation's lines are read but not separately
   * written down.
   */
  const booksLines = recording !== null && earnsByLine(recording.dailyGoal);

  /**
   * What the category being recorded into is working through, and how far
   * through it the user is.
   *
   * All three come off queries already on this screen, so nothing new is asked
   * of the database. `tracked` is the guard: both queries return `[]` before
   * they have run and for a category that tracks the whole mushaf, and every
   * sentence below would be a different lie under each reading.
   */
  const trackedRanges = useMemo(
    () => (recording ? (rangesByCategory(rangeRows).get(recording.id) ?? []) : null),
    [recording, rangeRows],
  );
  const trackedSpans = useMemo<PageRange[] | null>(
    () => (trackedRanges ? spansOf(trackedRanges) : null),
    [trackedRanges],
  );
  const coveredNow = useMemo(
    () => (recording ? coveredFor(recording) : null),
    [recording, coveredFor],
  );
  const progress = useMemo(
    () => (trackedSpans && coveredNow ? spansProgress(trackedSpans, coveredNow) : null),
    [trackedSpans, coveredNow],
  );
  const tracked =
    trackedSpans !== null && rangesLoadedAt !== undefined && coveredLoadedAt !== undefined;

  /**
   * Whether what is on screen is outside everything this category tracks.
   *
   * His complaint, and it is a fair one: *"while reading i finished where range
   * finished, then i started to reading forward automatically — it shouldn't
   * have"*. Reading on past the end of a range is a perfectly normal thing to
   * do, but filing those pages under a category that does not cover them puts
   * reading on the record that the range's own bar can never show — so the pages
   * stop being recorded here, and the reader says why.
   *
   * A spread straddling the boundary is not outside: one leaf is still in the
   * range, and that leaf still records. Only when nothing on screen belongs to
   * the category is the user actually past the end of it.
   */
  const outside = useMemo(() => {
    if (!tracked || !trackedSpans || page === null) return false;
    const on = pagesOnScreen(page, dual);
    return on.length > 0 && on.every((p) => !inSpans(trackedSpans, p));
  }, [tracked, trackedSpans, page, dual]);

  /**
   * What to say about being off the range, and the one thing to do about it.
   *
   * Where it goes, in order: the next stretch the category tracks — *"if i have
   * set another range in category, app should tell me should i continue from
   * that range"* — and failing that, a page of the range still unread, which is
   * the other half of the same complaint.
   */
  const notice = useMemo(() => {
    if (!outside || !trackedSpans || !coveredNow || !progress || !recording || page === null) {
      return null;
    }
    const end = spanEndBefore(trackedSpans, page);
    const to = nextSpanStart(trackedSpans, page) ?? firstUnread(trackedSpans, coveredNow);
    return {
      text:
        end === null
          ? // Before the range even starts — the pages ahead are its, not these.
            tr('read.outsideStart', { name: recording.name, page: trackedSpans[0]?.from ?? 1 })
          : progress.remaining > 0
            ? tr('read.outsideLeft', {
                name: recording.name,
                page: end,
                count: progress.remaining,
              })
            : tr('read.outsideEnd', { name: recording.name, page: end }),
      jump: to === null ? null : { page: to, label: tr('read.goToPage', { page: to }) },
    };
  }, [outside, trackedSpans, coveredNow, progress, recording, page, tr]);

  /**
   * The notice, held where a timer can read it without owning it.
   *
   * The effect that shows it waits fifteen seconds — long enough that turning a
   * page on the way past says nothing — and the wording depends on how much of
   * the range is left, which changes on every write. Keeping it in a ref is what
   * stops each of those writes tearing the timer down and starting it again.
   */
  const noticeRef = useRef(notice);
  useEffect(() => {
    noticeRef.current = notice;
  }, [notice]);

  // Reading only counts while the app is in front of you. The tab stays mounted
  // when you switch away from it, and a backgrounded app keeps its timers, so
  // without both of these a page left open would record itself from your pocket.
  const focused = useIsFocused();
  /*
   * Opened from a screen outside the tabs — a search result, a favourite, a
   * subject. expo-router pushes a second copy of the whole tab shell for that,
   * and its tab router sends back to Today first (reported 2026-10-21: "when I
   * go back it leads me to Today"). Back here pops that copy instead, which
   * lands on the screen the ayah was opened from, its results still there.
   */
  const cameFrom = useRef(params.from || '');
  if (params.from && !cameFrom.current) cameFrom.current = params.from;
  useEffect(() => {
    if (!focused || !cameFrom.current) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.dismiss();
      return true;
    });
    return () => sub.remove();
  }, [focused, router]);
  const [foreground, setForeground] = useState(true);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setForeground(s === 'active'));
    return () => sub.remove();
  }, []);

  /**
   * Lets go of an undo, and of a page already recorded, once you leave them.
   *
   * An undo says "not this page, not now" — it does not say "never again". Once
   * the page is off screen the statement is spent, so coming back to it and
   * reading it properly records it like any other page. Everything still on
   * screen keeps its key, which is what makes the undo hold against the dwell
   * effect re-running under you: tab focus, backgrounding, rotation.
   *
   * `handled` is pruned by the same rule and for the same reason: it exists to
   * stop a page on screen recording itself twice, not to bar it forever.
   */
  useEffect(() => {
    if (page === null || recordingId === null) return;
    const onScreen = new Set(
      pagesOnScreen(page, dual).map((p) => undoKey(recordingId, today, p)),
    );
    for (const set of [undone.current, handled.current]) {
      for (const key of set) {
        if (!onScreen.has(key)) set.delete(key);
      }
    }
  }, [page, dual, recordingId, today]);

  /**
   * Says, once, that reading has left the range.
   *
   * On the same fifteen-second clock the recording itself runs on, and for the
   * same reason: turning a page on the way past is not a statement about
   * anything, and a notice that fires on every swipe past the end of a range
   * would be the app talking over the mushaf. Cleared the moment a tracked page
   * comes back on screen, so it is once per excursion rather than once per page.
   */
  useEffect(() => {
    if (!outside) {
      announcedOutside.current = false;
      return;
    }
    if (recordingId === null || !focused || !foreground) return;
    if (announcedOutside.current) return;
    const id = setTimeout(() => {
      announcedOutside.current = true;
      const said = noticeRef.current;
      if (said) setFlash({ text: said.text, fresh: false, receipt: null, jump: said.jump });
    }, DWELL_MS_PER_PAGE);
    return () => clearTimeout(id);
  }, [outside, recordingId, focused, foreground, page, dual]);

  /**
   * The moment the range is finished.
   *
   * Announced from the progress rather than from the write that completed it,
   * because the last page of a range is not always the last page read — filling
   * in a gap behind you finishes it just as truly, and a check bolted onto the
   * recording call would miss that. `done > 0` keeps an empty round from
   * announcing itself finished the instant its total is known.
   *
   * Once per category per round: the ref holds both, so starting the next round
   * re-arms it and nothing else does.
   */
  useEffect(() => {
    if (!tracked || !recording || !progress) return;
    if (progress.remaining !== 0 || progress.done === 0) return;
    const key = `${recording.id}:${recording.round}`;
    if (announcedRound.current === key) return;
    announcedRound.current = key;
    void hapticSaved();
    setRoundDone({
      categoryId: recording.id,
      name: recording.name,
      round: recording.round,
      total: progress.total,
    });
  }, [tracked, recording, progress]);

  /**
   * Round N+1, from the reader.
   *
   * The same call Today and Tracking make — nothing is deleted, the round is a
   * watermark on the review ids — plus the two things only the reader has to do:
   * turn back to the first page of the range, and forget what this visit has
   * already handled. Without that second part the page in front of you belongs
   * to the old round's `handled` set and would sit there recording nothing.
   */
  const startRound = useCallback(async () => {
    const done = roundDone;
    if (!done) return;
    setRoundDone(null);
    const round = await startNextRound(done.categoryId, done.round);
    undone.current.clear();
    handled.current.clear();
    dwell.current = null;
    const first = trackedSpans?.[0]?.from ?? 1;
    goTo(clampPage(first));
    void hapticSaved();
    if (round !== null) {
      setFlash({ text: tr('read.roundStarted', { count: round }), fresh: true, receipt: null });
    }
  }, [roundDone, trackedSpans, goTo, tr]);

  /**
   * Auto-sync: a page that stays on screen long enough has been read.
   *
   * **One leaf at a time.** The clock is spent on a single page — the right-hand
   * one first, since that is where an RTL book is read from — and only when that
   * page has had its fifteen seconds does the left one start earning its own.
   * A spread therefore lands page 421 at fifteen seconds and page 422 at thirty,
   * instead of landing both at thirty or, if you turned over first, neither. The
   * arithmetic is in `tickDwell`; this effect only supplies the clock, the queue
   * and the write.
   *
   * The tick is torn down and rebuilt on every dependency change, but the count
   * lives in `dwell` and outlives it, so rotating the phone keeps the seconds
   * already earned. What clears the count is a real interruption — leaving the
   * tab or the app, below — or moving to another page, which `tickDwell` decides
   * for itself.
   */
  useEffect(() => {
    if (page === null || !focused || !foreground) {
      // Putting the app down mid-page is a break, and the page starts again when
      // you come back to it. Rotation does not come through here, which is the
      // distinction the whole arrangement is for.
      dwell.current = null;
      return;
    }

    /*
      Free reading: nothing is being recorded, and the reader says so once.

      Not a prompt and not a modal — the user came here to read, and asking
      "where should this go?" over a page they opened on purpose is how the old
      auto-opening sheet got in the way. But saying nothing at all is the other
      failure: someone who *meant* to be tracking has no way to tell the app
      quietly not recording from the app quietly not working. So the same pill
      that confirms a logged page appears once per session, offering the chip's
      question and going away by itself if it is not the one you wanted.
    */
    if (recordingId === null) {
      if (offeredCategory.current || !categories?.length) return;
      const id = setTimeout(() => {
        offeredCategory.current = true;
        setFlash({ text: tr('read.freeReading'), fresh: false, receipt: null });
      }, DWELL_MS_PER_PAGE);
      return () => clearTimeout(id);
    }

    // The write outlives the tick, so the page can turn while it is in flight.
    // Without this the confirmation for a page you have already left would
    // appear over the one you are now reading.
    let live = true;
    let ticker: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (ticker !== null) clearInterval(ticker);
      ticker = null;
    };

    // Real elapsed time rather than one tick per fire: a throttled or delayed
    // timer would otherwise make a page take longer than fifteen seconds of
    // actual reading, and `tickDwell` caps the other direction.
    let last = Date.now();
    ticker = setInterval(() => {
      const now = Date.now();
      const delta = now - last;
      last = now;

      // Reciting: the cover records, the clock does not. See `recitingRef`.
      if (recitingRef.current) {
        dwell.current = null;
        return;
      }

      /*
        What is left to record from what is on screen, in reading order.

        Anything undone *while still on this page* is left out, or the tick would
        simply put it back; anything already recorded this visit is left out too,
        or a spread left open would log its leaves over and over. The pruning
        effect above lets both keys go once the page does.
      */
      const queue = pagesOnScreen(page, dual).filter((p) => {
        const key = undoKey(recordingId, today, p);
        if (undone.current.has(key) || handled.current.has(key)) return false;
        // Outside everything the category tracks: not this category's reading,
        // whatever else it is. See `outside` above for why, and the notice that
        // says so rather than leaving the silence to be read as a fault.
        return !trackedSpans || inSpans(trackedSpans, p);
      });
      if (!queue.length) {
        // Both leaves are dealt with; nothing left for a clock to measure until
        // the page turns, which rebuilds this effect anyway.
        dwell.current = null;
        stop();
        return;
      }

      const { dwell: next, record } = tickDwell(dwell.current, queue, delta, DWELL_MS_PER_PAGE);
      dwell.current = next;
      if (record === null) return;

      // Marked before the write, not after: the next tick is a second away and
      // the round trip to SQLite may not have come back, and a page recorded
      // twice is a duplicate row on the wall.
      handled.current.add(undoKey(recordingId, today, record));

      void (async () => {
        const result = await recordDwell({
          categoryId: recordingId,
          pages: [record],
          // What else is lying open, so a spread's left-hand leaf is not taken
          // for a page the reader has turned over from.
          onScreen: pagesOnScreen(page, dual),
          // And the pages whose lines were counted rather than guessed at, so
          // turning over does not round a half-recited page up to a whole one.
          measured: [...recited.current],
          // A lines target records what the cover reveals, never the clock.
          revealOnly: canTasmee,
        });
        const name = recording?.name ?? '';

        // Nothing recorded, and during a recitation nothing to say either: the
        // cover is doing the recording. Otherwise say how lines get recorded,
        // or the wait ends in silence.
        if (result.kind === 'reveal') {
          if (!live || tasmeeRef.current !== null) return;
          setFlash({ text: tr('read.revealToLog', { page: result.page }), fresh: false, receipt: null });
          return;
        }

        /*
          A target of less than a page: this sitting earned the day's share of
          the page rather than the page. Nothing is logged and there is nothing
          to undo, so the pill says where the page has got to instead — without
          it, someone reading three lines a day would sit through the wait and
          see the app do nothing at all. See `src/lib/credit.ts`.
        */
        if (result.kind === 'part') {
          if (result.added > 0) queueReminderSync();
          if (!live) return;
          if (result.added > 0) void hapticSaved();
          setFlash({
            text:
              result.added > 0
                ? `${tr('read.linesOnPage', {
                    page: result.page,
                    done: linesOf(result.earned),
                    total: LINES_PER_PAGE,
                  })} · ${name}`
                : tr('read.shareDone', { page: result.page }),
            fresh: result.added > 0,
            receipt: null,
          });
          return;
        }

        const { logged, skipped, receipt } = result;
        // Today's reading may now be done, in which case today's reminder for
        // this category has to come out of the queue. Coalesced, because this
        // runs once a page — see `queueReminderSync`. Outside the `live` guard
        // deliberately: the queue is wrong whether or not this screen is still
        // mounted to hear about it.
        if (logged.length) queueReminderSync();

        if (!live) return;
        if (logged.length) {
          void hapticSaved();
          setFlash({
            text: `${pageWord(tr, logged)} · ${name}`,
            fresh: true,
            receipt,
            // Only a pill about pages just logged may ask how it went, and only
            // if the user asked to be asked. Never during a recitation: the
            // sheet at the end of the page asks the same question with the
            // slips counted, and being asked twice about one page is how an
            // answer stops meaning anything.
            rate: canRate && tasmeeRef.current === null,
          });
        } else if (skipped.length) {
          // Silence here reads as a bug — the user waited and nothing happened.
          // The receipt is kept rather than dropped: `recordPageRead` returns one
          // whenever it moved the bookmark, even with no fresh rows, and without
          // it that move is the one thing the reader does that cannot be undone.
          setFlash({
            text: tr('read.alreadyToday', { pages: pageWord(tr, skipped) }),
            fresh: false,
            receipt,
          });
        }
      })();
    }, DWELL_TICK_MS);

    return () => {
      live = false;
      stop();
    };
  }, [
    page,
    dual,
    recordingId,
    recording?.name,
    trackedSpans,
    focused,
    foreground,
    today,
    categories?.length,
    canRate,
    canTasmee,
    tr,
  ]);

  /**
   * Takes back the log the pill is describing.
   *
   * Deliberately survives a page turn: the moment you realise you logged the
   * wrong page is usually the moment after you have moved off it, and the
   * receipt names its own rows, so the undo stays exact wherever the reader is.
   */
  const undoLast = useCallback(() => {
    const receipt = flash?.receipt;
    if (!receipt) return;
    // A receipt carrying no rows is a bookmark move on its own — the pages were
    // already logged today, and `recordPageRead` only hands one back at all when
    // it moved your place. Naming it that way rather than saying "Undone · Page
    // undefined", which is what counting an empty list gets you.
    const text = receipt.pages.length
      ? tr('read.undone', { pages: pageWord(tr, receipt.pages) })
      : tr('read.bookmarkBack');
    // Cleared first, so a second tap cannot fire the same undo twice.
    setFlash({ text, fresh: false, receipt: null });
    for (const p of receipt.pages) undone.current.add(undoKey(receipt.categoryId, today, p));
    void hapticSelect();
    void undoPageRead(receipt);
    // Undoing can put the day back under its target, which puts today's reminder
    // back in the queue. Same reconcile, run in the other direction.
    if (receipt.pages.length) queueReminderSync();
  }, [flash?.receipt, today, tr]);

  /**
   * How long each page was actually open — measured from the clock, not counted.
   *
   * **No timer.** The dwell's ticker stops the moment both leaves are recorded,
   * and it caps at fifteen seconds anyway, so it can only ever report fifteen.
   * Running a second interval for the whole time the mushaf is open would be a
   * real battery cost for a statistic. Two timestamps cost nothing: note when
   * the pages came on screen, and when they leave, the difference is how long
   * they were there.
   *
   * Keyed on what is on screen rather than on `page`, so both leaves of a spread
   * are credited — they were both open and both being read.
   *
   * **Only while focused and in the foreground**, which is the same guard the
   * dwell uses and the reason a phone in a pocket cannot run up hours. The cap
   * below is the belt to that braces: a reader left open on a desk while its
   * owner does something else is not twenty minutes of reading, and one such
   * page would drag a mean badly — `medianSeconds` is chosen partly for that,
   * but there is no reason to write the number down in the first place.
   */
  const visitStarted = useRef<{ pages: number[]; at: number } | null>(null);
  useEffect(() => {
    if (!canTime || recordingId === null || page === null || !focused || !foreground) {
      visitStarted.current = null;
      return;
    }
    const started = { pages: pagesOnScreen(page, dual), at: Date.now() };
    visitStarted.current = started;
    const category = recordingId;
    const day = today;
    return () => {
      visitStarted.current = null;
      const elapsed = (Date.now() - started.at) / 1000;
      // Under the dwell is a page turned past, not a page read; over the cap is
      // a reader left open. Neither is a duration worth recording.
      if (elapsed < DWELL_MS_PER_PAGE / 1000 || elapsed > MAX_VISIT_SECONDS) return;
      for (const p of started.pages) {
        void addSeconds({ categoryId: category, page: p, date: day, seconds: elapsed });
      }
    };
  }, [canTime, recordingId, page, dual, focused, foreground, today]);

  /**
   * Puts the cover on a page, picking up at the lines already read on it.
   *
   * Five lines yesterday and two today is seven, so the recitation resumes at
   * the sixth rather than asking for the first five again. Covered from the top
   * at once and lowered once the saved count arrives, so the page is never left
   * bare while it is read.
   */
  const coverPage = useCallback(
    (p: number) => {
      setTasmee(startTasmee(p));
      // A fresh cover has a fresh tally; slips from an earlier pass stay filed.
      coverSlips.current = null;
      if (recordingId === null) return;
      void linesOnPage(recordingId, p).then((from) => {
        if (from > 0) {
          setTasmee((cur) => (cur && cur.page === p && cur.revealed === 0 ? startTasmee(p, from) : cur));
        }
      });
    },
    [recordingId],
  );

  /**
   * The cover follows the reader.
   *
   * A tasmee' is still of *one page* — the cover never spans a spread, and the
   * lines revealed on the page you have left do not carry over to the next one.
   * What carries over is the **mode**: turn the page while reciting and the new
   * page arrives covered, ready for its first line, rather than bare with the
   * bar gone.
   *
   * Two things end it, and turning a page is neither: Stop, and switching the
   * feature off. A page recited through keeps its spent cover, so the cover
   * does not drop straight back onto it while its verdict is asked.
   */
  useEffect(() => {
    if (!canTasmee) {
      setReciting(false);
      if (tasmee) setTasmee(null);
      return;
    }
    if (!reciting) {
      if (tasmee) setTasmee(null);
      return;
    }
    if (page === null) return;
    const onScreen = pagesOnScreen(page, dual);
    // Nothing to cover, and nothing to loop over: a page outside the mushaf
    // would otherwise never satisfy the check below.
    if (!onScreen.length) return;
    // Still looking at the page under the cover — in a spread that includes the
    // leaf beside it, which is on screen and is nobody's test.
    if (tasmee && onScreen.includes(tasmee.page)) return;
    coverPage(page);
  }, [tasmee, reciting, canTasmee, page, dual, coverPage]);

  /** A credit belongs to one category and one day; so does this. */
  useEffect(() => {
    recited.current.clear();
  }, [recordingId, today]);

  /**
   * Marks a slip on the page in front of you.
   *
   * In a spread that is the right-hand leaf, which is where reading starts and
   * where the reader's own "current page" already points. One tap, no
   * confirmation, and the pill says what the count now stands at — a slip is a
   * note to yourself, and asking "are you sure" about a note is how notes stop
   * being taken.
   *
   * Written at once, whether or not the page has logged itself yet. With the
   * page covered the slip carries the line just uncovered, from either button —
   * the cover's "I slipped" or the bar's Slip — and the cover's tally counts it.
   */
  const slip = useCallback(
    async (target: number, at?: { word: string; line: number }) => {
      const cover = tasmeeRef.current;
      const line = at ? at.line : cover && cover.page === target && cover.revealed > 0 ? cover.revealed : null;
      // The cover's tally counts whatever the switches say, as it always has;
      // the bar's button only exists with the extra on.
      if (line !== null) setTasmee((cur) => (cur && cur.page === target ? markTasmeeSlip(cur, line) : cur));
      void hapticSelect();
      if (recordingId === null || (line === null && !canSlip)) return;
      const marked = await markSlipInDb({ categoryId: recordingId, page: target, date: today, line, word: at?.word });
      if (!marked) return;
      if (line !== null) {
        if (coverSlips.current?.page !== target) coverSlips.current = { page: target, ids: new Map() };
        const ids = coverSlips.current.ids;
        ids.set(line, [...(ids.get(line) ?? []), marked.id]);
      }
      const [ws, wa, wn] = (at?.word ?? '').split(':');
      setFlash({
        text: at
          ? tr('slip.onWord', { ayah: `${ws}:${wa}`, word: wn, page: target, line: at.line })
          : line !== null
            ? tr('slip.onLine', { page: target, line })
            : tr('slip.count', { count: marked.today, page: target }),
        fresh: false,
        receipt: null,
        slipOn: { id: marked.id, page: target, line },
      });
    },
    [recordingId, canSlip, today, tr],
  );

  /** A line going back under the cover takes its slips with it, here as in the tally. */
  const coverLast = useCallback(() => {
    const cover = tasmeeRef.current;
    if (!cover || cover.revealed <= 0) return;
    const ids = coverSlips.current?.page === cover.page ? coverSlips.current.ids.get(cover.revealed) : undefined;
    if (ids?.length) {
      coverSlips.current!.ids.delete(cover.revealed);
      for (const id of ids) void removeSlip(id);
    }
    setTasmee(hideLast(cover));
  }, []);

  /**
   * Records how a page went, from the pill.
   *
   * Every row the dwell just wrote, not just one: a spread lands two leaves
   * under one receipt, and asking twice about a single act of reading is a
   * question nobody answers the second time. The schedule is replayed by
   * `rateReview`, so the wall repaints on the next render without this screen
   * having to know that.
   */
  const rate = useCallback(
    async (rating: Rating, label: string) => {
      const receipt = flash?.receipt;
      if (!receipt?.reviewIds.length) return;
      const page = receipt.pages[0] ?? receipt.landed;
      // Cleared first, so the pill cannot be answered twice.
      setFlash({ text: tr('rate.saved', { rating: label, page }), fresh: false, receipt: null });
      void hapticSaved();
      await rateReviews(receipt.reviewIds, rating);
    },
    [flash?.receipt, tr],
  );

  /**
   * Books the lines a recitation has uncovered, as they are uncovered.
   *
   * The app knows exactly where the cover is — it put it there — so a page
   * recited eight lines into and then left is eight lines read, not nothing and
   * not a whole page. Written on every reveal rather than when the recitation
   * ends, because the ends are all the ways a reader stops: Stop, a page turn,
   * the tab, the phone. Only the last of those gets a chance to run cleanup, and
   * lines already counted should not depend on a graceful exit.
   *
   * `recordLinesRecited` returns null for a page already logged this round —
   * revealing it again is revision, and counting its lines as well as the page
   * is the double count that once had Tracking six pages ahead of the truth. It
   * also moves the bookmark to the ayah the cover stopped in, which is what
   * makes the reader reopen here.
   */
  const bookLines = useCallback(
    async (state: TasmeeState) => {
      if (recordingId === null) return;
      const credit = await recordLinesRecited({
        categoryId: recordingId,
        page: state.page,
        lines: state.revealed,
        date: today,
      });
      if (!credit) return;
      // The page keeps what it was given: see `measured` on `RecordReadInput`.
      recited.current.add(state.page);
      queueReminderSync();
    },
    [recordingId, today],
  );

  /**
   * Files a finished tasmee': the page, the verdict, and every line that went
   * wrong.
   *
   * The page is marked handled first, so the dwell that is still running
   * underneath does not announce the same page a second time a moment later —
   * it would be told "already today" and say so in a pill over the one this
   * just put up.
   */
  const recordTasmee = useCallback(
    async (state: TasmeeState) => {
      if (recordingId === null) return;
      handled.current.add(undoKey(recordingId, today, state.page));
      // A page recited through is a page logged whole; the part-credit it held
      // is gone, and with it any reason to keep it out of the turn-over rule.
      recited.current.delete(state.page);
      const result = await recordTasmeeInDb({
        categoryId: recordingId,
        page: state.page,
        date: today,
        // Unjudged until the bar's question is answered. See `filed`.
        rating: null,
      });
      if (result) setFiled({ page: result.page, reviewId: result.reviewId, rating: null });
      if (result && !result.logged) {
        setFlash({ text: tr('read.alreadyToday', { pages: pageWord(tr, [result.page]) }), fresh: false, receipt: null });
      }
      queueReminderSync();
    },
    [recordingId, today, tr],
  );

  /** The verdict on a page already filed — optional, and changeable until the page is turned. */
  const rateFiled = useCallback(
    async (rating: Rating, label: string) => {
      if (!filed) return;
      setFiled({ ...filed, rating });
      void hapticSaved();
      setFlash({ text: tr('rate.saved', { rating: label, page: filed.page }), fresh: false, receipt: null });
      await rateReview(filed.reviewId, rating);
    },
    [filed, tr],
  );

  /**
   * The one thing the pill offers, if anything.
   *
   * Computed once so that how long it stays up and what it says are decided
   * together — a pill carrying a button has to outlast the time it takes to
   * notice it and reach for it, and `FLASH_MS` is sized for a pill you only
   * read.
   */
  const flashAction = useMemo(() => {
    if (!flash) return undefined;
    if (flash.receipt) return { label: tr('read.undo'), a11y: tr('read.undoA11y'), onPress: undoLast };
    // A slip just marked. Above the jump and the standing invitation, because
    // it is about something that has already been written down.
    if (flash.slipOn != null) {
      const { id, page: on, line } = flash.slipOn;
      return {
        label: tr('read.undo'),
        a11y: tr('read.undoA11y'),
        onPress: () => {
          setFlash({ text: tr('slip.undone'), fresh: false, receipt: null });
          void hapticSelect();
          void removeSlip(id);
          if (line === null) return;
          const ids = coverSlips.current?.page === on ? coverSlips.current.ids.get(line) : undefined;
          if (ids) coverSlips.current!.ids.set(line, ids.filter((x) => x !== id));
          setTasmee((cur) => (cur && cur.page === on ? unmarkTasmeeSlip(cur, line) : cur));
        },
      };
    }
    // Somewhere to go: the next stretch of the range, the page still unread, or
    // the furthest page reached. The pill is the only place the offer is made,
    // so it takes precedence over the standing invitation to pick a category.
    if (flash.jump) {
      const to = flash.jump.page;
      return {
        label: flash.jump.label,
        a11y: tr('read.goToPageA11y', { page: to }),
        onPress: () => {
          setFlash(null);
          void hapticSelect();
          goTo(to);
        },
      };
    }
    if (recordingId !== null) return undefined;
    return {
      label: tr('read.track'),
      a11y: tr('read.trackA11y'),
      onPress: () => {
        // The chip is in the bottom bar the sheet closes onto, so the bars have
        // to come back with it — otherwise dismissing leaves nothing on screen
        // to change the answer.
        prefs.setChromeHidden(false);
        setPickerOpen(true);
      },
    };
  }, [flash, recordingId, undoLast, goTo, prefs.setChromeHidden, tr]);

  /**
   * The three answers, in the order they read as a scale.
   *
   * Built once rather than per render so that the pill does not remount its
   * buttons under a finger already on the way to one. The page named is the
   * receipt's first, which for a spread is the right-hand leaf — but the rating
   * is applied to every row that receipt wrote. See `rate`.
   */
  const ratingOptions = useMemo(() => {
    const page = flash?.receipt?.pages[0] ?? flash?.receipt?.landed ?? 0;
    const answers: { rating: Rating; key: 'rate.weak' | 'rate.okay' | 'rate.solid' }[] = [
      { rating: 1, key: 'rate.weak' },
      { rating: 2, key: 'rate.okay' },
      { rating: 3, key: 'rate.solid' },
    ];
    return answers.map(({ rating, key }) => {
      const label = tr(key);
      return {
        label,
        a11y: tr('rate.a11y', { page, rating: label }),
        onPress: () => void rate(rating, label),
      };
    });
  }, [flash?.receipt, rate, tr]);

  useEffect(() => {
    if (!flash) return;
    // A pill that is asking outlives one that is merely offering, which outlives
    // one that is only telling you something. See `RATE_MS`.
    const asking = Boolean(flash.rate && flash.receipt?.reviewIds.length);
    const life = asking ? RATE_MS : flashAction ? UNDO_MS : FLASH_MS;
    const id = setTimeout(() => setFlash(null), life);
    return () => clearTimeout(id);
  }, [flash, flashAction]);

  /**
   * The controls show themselves, then get out of the way — the page is what you
   * came for. Held open while a sheet is up, and restarted whenever they are
   * shown again or the page changes, so a deliberate tap is never cut short.
   *
   * The category sheet counts as one of those: closing it onto a bar that had
   * timed out underneath would hide the very chip the sheet was asking about.
   */
  useEffect(() => {
    // Reciting counts as a sheet being up. The tasmee' bar carries the only way
    // to move the cover, and a bar that fades out four seconds into a page the
    // user is still reciting would strand them looking at a covered page with
    // nothing to press. Sideways that bar stands on its own whatever the chrome
    // does, and the height matters more, so there the timer runs.
    //
    // So does the translation panel. It rides on the chrome, and timing the
    // chrome out took the panel with it a few seconds into reading an ayah's
    // meaning — the one thing the panel is for. A tap on the page still hides both.
    if (prefs.chromeHidden || indexOpen || pickerOpen || (tasmee && !landscape) || (translationOn && trOpen)) return;
    const id = setTimeout(() => prefs.setChromeHidden(true), AUTO_HIDE_MS);
    return () => clearTimeout(id);
  }, [
    prefs.chromeHidden,
    prefs.setChromeHidden,
    indexOpen,
    pickerOpen,
    tasmee,
    landscape,
    translationOn,
    trOpen,
    page,
    prefs.dimStep,
    prefs.pageMode,
  ]);

  // Belt and braces for the first paint. `initialScrollIndex` is applied by
  // FlatList before layout has necessarily settled, and on Android a 604-cell
  // horizontal list can come up showing nothing. Once the width is known, put the
  // list where it belongs exactly once per mode/width — after that the user's
  // scrolling owns the position.
  const anchoredFor = useRef<string | null>(null);
  useEffect(() => {
    if (page === null || box.w <= 0) return;
    const key = `${dual ? 'dual' : 'single'}-${Math.round(box.w)}`;
    if (anchoredFor.current === key) return;
    anchoredFor.current = key;
    listRef.current?.scrollToOffset({ offset: indexOfPage(page, dual) * box.w, animated: false });
  }, [page, dual, box.w]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== box.w || height !== box.h) setBox({ w: width, h: height });
  };
  const onBarLayout = (which: 'top' | 'tasmee' | 'bottom') => (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    setBarH((prev) => (prev[which] === h ? prev : { ...prev, [which]: h }));
  };

  // Always the full width. There used to be a Fit ⇄ Fill toggle, and the user
  // dropped Fit: on a narrow screen the two are identical anyway (a page is
  // width-limited there), so Fit only ever differed sideways, where it bought
  // whole pages at the cost of leaving 45% of the screen as empty margin.
  const leaves = dual ? 2 : 1;
  /*
   * The tajwid key, cropped off the foot of the page when the user has asked for
   * it — and the aspect ratio has to follow, or the page is distorted.
   *
   * The crop does **not** make the text bigger. Fill mode sets the scale from
   * the width, and the width has not changed; what changes is that the page's
   * box is a tenth shorter, so a tenth more of the *text* is on screen before
   * it has to be scrolled. That is the whole of the benefit and it is worth
   * having — but it is not magnification, which is why the catalogue says "more
   * of the page to read" rather than "larger".
   *
   * What the matching aspect prevents is worse than a gap. `MushafPage` draws
   * the image at `boxH / (1 - crop)`; hand it a box sized to the *file's*
   * aspect and that height is 10% taller than the page's natural one at this
   * width, so every letter would be stretched vertically. See `pageAspect`.
   */
  const crop = hideKey ? TAJWID_KEY_CROP : 0;
  /*
   * Under the cover, the page is laid out *between* the bars rather than behind
   * them.
   *
   * Everywhere else the bars float over the page, which is what gives the mushaf
   * the whole screen. That cannot stand during tasmee': the tasmee' bar is the
   * tallest of them — a status line and a row of controls — and the foot of
   * the page disappears behind it. The cover's own edge is down there, and so are the
   * last two lines, so the lines you are tested on last were the two you could
   * not see, with no scroll able to reach them (the page ends where the bar
   * begins). Insetting the page instead costs nothing: it is not scaled down,
   * only moved up, and where it no longer fits it becomes scrollable within the
   * space that is actually visible.
   */
  /*
   * The translation panel takes the same way out as the tasmee' bar: the page
   * is laid out above it, not behind it, so the ayahs being read about stay in
   * sight. It is chrome, so it goes when the chrome does; and it gives way to
   * tasmee' entirely — a translation of the covered lines would be a prompt.
   */
  const panelOpen = translationOn && trOpen && !tasmee && !prefs.chromeHidden;
  const panelH = Math.round(box.h * (trTall ? 0.62 : 0.42));
  const pagerInset = tasmee
    ? { top: prefs.chromeHidden ? 0 : barH.top, bottom: barH.tasmee }
    : panelOpen
      ? { top: barH.top, bottom: barH.bottom + panelH }
      : { top: 0, bottom: 0 };
  /** Filling the width can make the page taller than the screen; then it scrolls. */
  const availH = Math.max(0, box.h - pagerInset.top - pagerInset.bottom);
  // Two pages go edge to edge, widened sideways rather than scrolled (see `fitSpread`); one fills the width.
  /**
   * The height one upright page may fill. While reading it is the whole screen
   * less the cutout and the gesture bar, whatever bars are up: they float over the
   * page, and the tab bar going away must not lay the page out again. The insets
   * are those the app started with, since hiding the status bar changes them.
   */
  const edges = initialWindowMetrics?.insets ?? insets;
  const inset = tasmee !== null || panelOpen;
  const room = inset
    ? availH - (prefs.chromeHidden ? edges.top * 2 : 0)
    : Math.max(box.h, win.height) - edges.top - edges.bottom;
  const fitted = useMemo(() => {
    if (!dual) {
      const one = fillPageWidth(box.w, pageAspect(crop), 1, metrics.gutter);
      return { w: one.w, h: fillScreen(one.h, room, PAGE_STRETCH) };
    }
    // Reciting keeps the height the page is read at, and scrolls it after the
    // cover. Fitted between the bars, a sideways page had fifteen lines in a
    // third of the screen, too small to read (his report, 2026-12-27).
    return fitSpread(box.w, tasmee ? box.h : availH, pageAspect(crop), metrics.gutter);
  }, [dual, box.w, box.h, tasmee !== null, availH, room, crop, metrics.gutter]);
  // A page made to fill the screen is taller than the box only while the tab bar
  // is up, and then the bar floats over its foot, as it always did.
  const filled = !dual && !inset && fitted.h <= room + 1;
  const scrolls = !filled && fitted.h > availH + 1;
  /** What a pinch scales: both leaves and the gutter between them, as one sheet. */
  const spreadW = dual ? fitted.w * leaves + metrics.gutter : fitted.w;

  /*
   * The curl (2026-10-28, see `PageCurl`). It draws the bare scans, so it stands
   * aside whenever the page on screen is more than that: under the tasmee'
   * cover, which it would lift; zoomed in; scrolling a page taller than the
   * screen; and for anyone who has asked the phone for less motion. The
   * FlatList's own swipe turns the page then, as it always did.
   */
  const [lessMotion, setLessMotion] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setLessMotion);
  }, []);
  const curlOn = CURL_SUPPORTED && !zoomed && !tasmee && !scrolls && !lessMotion;
  const curlPages = useMemo(() => {
    const cur = pagesInSlotOf(page ?? 1, dual);
    const step = dual ? 2 : 1;
    const first = cur[0];
    return {
      cur,
      next: first + step <= TOTAL_PAGES ? pagesInSlotOf(first + step, dual) : null,
      prev: first - step >= 1 ? pagesInSlotOf(first - step, dual) : null,
    };
  }, [page, dual]);
  const onCurlTurn = useCallback(
    (d: 1 | -1) => {
      const to = d > 0 ? curlPages.next : curlPages.prev;
      if (to) goTo(to[0]);
    },
    [curlPages, goTo],
  );

  /*
   * The page follows the cover down.
   *
   * Insetting the page between the bars is what makes the foot of it reachable
   * at all (see `pagerInset`), but reachable is not the same as visible: fill
   * the width on a phone and the page is taller than the space left, so the
   * last lines sit below the fold and revealing one shows nothing. *"If I
   * reveal I cannot even see the line afterwards."* Scrolling by hand after
   * every reveal is not a thing to ask of someone reciting.
   *
   * So the scroller is nudged to keep the cover's edge — which is where the
   * newly revealed line ends — just inside the bottom of the visible page. It
   * clamps at zero, so the first half of a page never moves at all, and it
   * follows the cover *back up* when a line is covered again. Keyed on the line
   * count rather than on `tasmee`, so marking a slip does not yank a page the
   * user has scrolled by hand.
   */
  const recitingPage = tasmee?.page ?? null;
  /**
   * The other leaf of a spread, still to be recited: the one after the page
   * under the cover. Reported 2026-11-17: in a spread only the right-hand leaf
   * was covered, so the left lay open beside it and was never tested — turning
   * on skipped it. It is now covered whole until its turn, and the bar offers
   * it once the first leaf is through.
   */
  const onScreenNow = page === null ? [] : pagesOnScreen(page, dual);
  /**
   * The page the bar offers once this one is through: the other leaf, or, since
   * 2026-12-27, the page over the turn. Only the leaf had a button before, so
   * upright and at the end of a spread there was nothing to press.
   */
  const nextToRecite = tasmee && tasmee.page < TOTAL_PAGES ? tasmee.page + 1 : null;
  const revealedLines = tasmee?.revealed ?? 0;
  useEffect(() => {
    if (recitingPage === null || !scrolls) return;
    const edge = coverTop(recitingPage, revealedLines) * fitted.h;
    recitedScroll.current?.scrollTo({
      y: Math.max(0, edge + space.lg - availH),
      animated: true,
    });
  }, [recitingPage, revealedLines, scrolls, fitted.h, availH]);

  // Depend on the actions, not the whole store: zustand actions keep their
  // identity, so a page's gesture isn't rebuilt every time dim or chrome changes.
  const { toggleChrome } = prefs;
  const onSingleTap = useCallback(() => toggleChrome(), [toggleChrome]);
  // Not while reciting: the ayah's translation under a covered line is a prompt.
  const ayahPressOn = translationOn && !tasmee;
  const onAyahPress = useCallback(
    (p: number, x: number, y: number) => {
      const found = ayahAt(p, x, y);
      if (!found) return;
      void hapticSelect();
      setPopAyah(found);
    },
    [],
  );
  /*
   * The popup's arrows step by ayah, and the page behind it follows when a step
   * crosses onto another one. Not while reciting: the popup can only be open
   * then from Search, and turning would move the reciter off the covered page.
   */
  const onPopAyahChange = useCallback(
    (next: AyahRef) => {
      setPopAyah(next);
      if (tasmee || page === null) return;
      const to = pageToFollow(pageOfAyah(next.surah, next.ayah), page, dual);
      if (to === null) return;
      // Only the current page reports its zoom, and the new one never will.
      setZoomed(false);
      goTo(to);
    },
    [tasmee, page, dual, goTo],
  );
  /*
   * While reciting, a double tap or long press on an uncovered word marks the
   * slip on that word ("surah:ayah:word"), ready for a partner's tasmee' or a
   * listening check to write the same thing later. Only the public build's
   * drawn mushaf knows its words (`wordAt`); on the scans the gesture is not
   * offered, so a single tap there never waits to see if a second is coming.
   */
  const wordSlipOn = IS_PUBLIC_EDITION && tasmee !== null && recordingId !== null;
  const onWordSlip = useCallback(
    (p: number, x: number, y: number) => {
      const cover = tasmeeRef.current;
      if (!cover || cover.page !== p || y >= coverTop(p, cover.revealed)) return;
      const word = wordAt(p, x, y);
      if (word) void slip(p, { word, line: lineAt(p, y) });
    },
    [slip],
  );

  // Changing mode changes which index a page lives at. The list remounts on its
  // key and the anchor effect below puts it back, so nothing to do here but flip
  // the preference.
  const cyclePageMode = () => prefs.cyclePageMode(landscape);

  // Named for what they do, not how they work: Auto follows the phone, 2 pages
  // pins the count, Locked freezes the screen sideways.
  const modeLabel = tr(
    prefs.pageMode === 'auto'
      ? 'read.modeAuto'
      : prefs.pageMode === 'dual'
        ? 'read.modeDual'
        : 'read.modeLocked',
  );
  // What the *next* tap does. The cycle is not uniform: sideways it is
  // Auto ⇄ Locked, upright Auto ⇄ 2 pages.
  const modeA11y = tr(
    prefs.pageMode === 'auto'
      ? landscape
        ? 'read.modeAutoLandscapeA11y'
        : 'read.modeAutoPortraitA11y'
      : prefs.pageMode === 'dual'
        ? landscape
          ? 'read.modeDualLandscapeA11y'
          : 'read.modeDualPortraitA11y'
        : 'read.modeLockedA11y',
  );
  const modeIcon =
    prefs.pageMode === 'locked' ? 'lock-closed' : dual ? 'book' : 'document-outline';

  const dim = dimOpacity(prefs.dimStep);
  const heading = page === null ? '' : readerHeading(page);
  const count = slotCount(dual);
  const listKey = `${dual ? 'dual' : 'single'}-${Math.round(box.w)}`;

  const readerGround = READER_GROUND[t.dark ? 'dark' : 'light'] ?? t.bg;
  const spineLine = dual ? SPINE_LINE[t.dark ? 'dark' : 'light'] : null;
  if (page === null) {
    return <View style={[styles.fill, { backgroundColor: readerGround }]} onLayout={onLayout} />;
  }

  return (
    <View style={[styles.fill, { backgroundColor: readerGround }]}>
      {/* True full screen while reading: the status bar goes too. */}
      <StatusBar hidden={prefs.chromeHidden} style={t.dark ? 'light' : 'dark'} />

      {/* `box` is this view's own frame, which the padding does not change — so
          the pager still measures the whole screen and only the page inside it
          is inset. See `pagerInset`. */}
      <View
        style={[styles.pager, { paddingTop: pagerInset.top, paddingBottom: pagerInset.bottom }]}
        onLayout={onLayout}>
        {fitted.w > 0 ? (
          <PageCurl
            enabled={curlOn}
            dual={dual}
            pages={curlPages}
            leafW={fitted.w}
            leafH={fitted.h}
            crop={crop}
            gutter={metrics.gutter}
            ground={readerGround}
            spine={spineLine}
            onTurn={onCurlTurn}>
          <FlatList
            ref={listRef}
            // Remount on a mode or width change instead of trying to reconcile a
            // list whose every offset just changed.
            key={listKey}
            data={slots}
            keyExtractor={(i) => String(i)}
            style={styles.list}
            horizontal
            pagingEnabled
            // The curl takes the swipe when it is on; see `curlOn`.
            scrollEnabled={!zoomed && !curlOn}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={indexOfPage(page, dual)}
            getItemLayout={(_, index) => ({ length: box.w, offset: box.w * index, index })}
            windowSize={3}
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            onScrollToIndexFailed={({ index }) => {
              // Every cell is exactly box.w wide, so a direct offset always works
              // even when the target has not been rendered yet.
              listRef.current?.scrollToOffset({ offset: index * box.w, animated: false });
            }}
            onMomentumScrollEnd={(e) => {
              const index = Math.round(e.nativeEvent.contentOffset.x / box.w);
              const next = clampPage(pageOfIndex(Math.max(0, Math.min(count - 1, index)), dual));
              if (next !== page) {
                setPage(next);
                persist(next);
              }
            }}
            renderItem={({ item: index }) => (
              <View style={[styles.cell, { width: box.w }]}>
                {/*
                  Tap target for the empty space beside the pages. A spread never
                  fills a wide screen — two portrait leaves cannot — so without
                  this, tapping the margin did nothing and hiding the controls
                  looked broken in dual mode. Rendered first, so it sits *under*
                  the pages and cannot double-fire with their own tap gesture.
                */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr('read.chromeA11y')}
                  onPress={onSingleTap}
                  style={styles.cellBackdrop}
                />
                {/* Right-hand leaf first: in a spread the odd page sits on the
                    right, and row-reverse puts it there without reordering. */}
                {(() => {
                  const inSlot = pagesInSlotOf(pageOfIndex(index, dual), dual);
                  /*
                    One pinch over the whole spread, not one per leaf.

                    `ZoomPan` is sized to exactly what is inside it — both pages
                    and the gutter between them in dual mode — so scaling moves
                    the pair together. Giving each page its own gesture is what
                    made a pinch on the right-hand leaf grow it sideways over the
                    left one, which stayed at 1: the two overlapped instead of
                    magnifying as one sheet of paper.
                  */
                  const spread = (
                    <ZoomPan
                      width={spreadW}
                      height={fitted.h}
                      resetKey={inSlot.join('-')}
                      // Only the slot you are looking at gets to say whether the
                      // pager is locked. FlatList keeps neighbours mounted, and
                      // each one reports "not zoomed" as it mounts — letting an
                      // off-screen cell speak would re-enable paging under a
                      // pinched-in page mid-drag.
                      onZoomChange={index === indexOfPage(page, dual) ? setZoomed : undefined}>
                      <View
                        style={[
                          styles.spread,
                          { width: spreadW, height: fitted.h },
                          dual && { gap: metrics.gutter },
                        ]}>
                        {inSlot.map((p) => (
                          <MushafPage
                            key={p}
                            page={p}
                            boxW={fitted.w}
                            boxH={fitted.h}
                            onSingleTap={onSingleTap}
                            onAyahPress={ayahPressOn ? onAyahPress : wordSlipOn ? onWordSlip : undefined}
                            crop={crop}
                            // The leaf after it waits fully covered for its turn.
                            // So do the pages a swipe would bring in.
                            cover={coverOn(p, onScreenNow, tasmee)}
                            // The line the "I slipped" button is about. Nothing
                            // before the first reveal, when there is no line yet
                            // to have been wrong about.
                            focus={
                              tasmee?.page === p && tasmee.revealed > 0
                                ? lineBand(p, tasmee.revealed)
                                : null
                            }
                          />
                        ))}
                        {spineLine ? (
                          <View
                            pointerEvents="none"
                            style={[styles.spine, { left: (spreadW - SPINE_W) / 2, backgroundColor: spineLine }]}
                          />
                        ) : null}
                      </View>
                    </ZoomPan>
                  );
                  // Filling the width makes the page taller than the screen, so it
                  // gets a vertical scroller. The opposite axis to the pager, so the
                  // two do not compete: drag sideways to turn, up and down to read.
                  return scrolls ? (
                    <ScrollView
                      // Only the cell holding the covered page claims the ref —
                      // its neighbours stay mounted either side of it, and the
                      // last one to mount would otherwise be the one the cover
                      // tried to scroll. See `recitedScroll`.
                      ref={(r) => {
                        if (tasmee && inSlot.includes(tasmee.page)) recitedScroll.current = r;
                      }}
                      style={styles.list}
                      contentContainerStyle={styles.scrollCell}
                      showsVerticalScrollIndicator={false}>
                      {spread}
                    </ScrollView>
                  ) : (
                    spread
                  );
                })()}
              </View>
            )}
          />
          </PageCurl>
        ) : null}
      </View>

      {!prefs.chromeHidden ? (
        <View
          onLayout={onBarLayout('top')}
          style={[
            styles.bar,
            styles.barTop,
            { backgroundColor: t.surface, borderBottomColor: t.line, paddingTop: insets.top + space.sm },
          ]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('read.indexA11y')}
            onPress={() => setIndexOpen(true)}
            style={({ pressed }) => [styles.headingBtn, pressed && styles.pressed]}>
            {/* Both lines clip rather than wrap: a long surah label used to push
                the buttons off the edge of the screen. */}
            <Text style={[styles.heading, { color: t.textDim }]} numberOfLines={1}>
              {heading || `Page ${page}`}
            </Text>
            <Text style={[styles.subheading, { color: t.textDim }]} numberOfLines={1}>
              {pageLabel(page)}
            </Text>
          </Pressable>
          <View style={[styles.barRight, { gap: metrics.gap }]}>
            <ToolButton
              icon={modeIcon}
              caption={modeLabel}
              a11y={modeA11y}
              metrics={metrics}
              theme={t}
              onPress={cyclePageMode}
            />
            <ToolButton
              icon={prefs.dimStep === 0 ? 'sunny-outline' : 'partly-sunny-outline'}
              caption={
                prefs.dimStep === 0 ? tr('read.bright') : tr('read.dim', { step: prefs.dimStep })
              }
              a11y={tr('read.dimA11y', { step: prefs.dimStep, max: DIM_LEVELS - 1 })}
              metrics={metrics}
              theme={t}
              onPress={prefs.cycleDim}
            />
            {/* The page dark on its own, his ask of 2026-12-24. Not offered in
                the dark theme, where the page already is. */}
            {appDark ? null : (
              <ToolButton
                icon={t.dark ? 'moon' : 'moon-outline'}
                caption={tr('theme.dark')}
                a11y={tr(t.dark ? 'read.darkOffA11y' : 'read.darkOnA11y')}
                metrics={metrics}
                theme={t}
                onPress={() => {
                  void hapticSelect();
                  const on = !t.dark;
                  useThemePrefs.getState().setReaderDark(on);
                  void putSetting(SETTING_READER_DARK, on ? '1' : '0');
                }}
              />
            )}
            {/*
              Reciting lives up here with the other two, not down beside Log.

              It is a way of *looking* at the page — the page mode, the night
              dim and this all change what is on screen — where Slip and Log
              change what is recorded. Splitting them that way is also what
              keeps either bar from carrying three tool buttons beside the page
              number and the category chip, which on a narrow phone squeezed the
              category name to nothing.
            */}
            {canTasmee ? (
              <ToolButton
                icon="eye-off-outline"
                caption={tr('tasmee.start')}
                metrics={metrics}
                theme={t}
                a11y={tr('tasmee.startA11y')}
                onPress={() => {
                  void hapticSelect();
                  setReciting(true);
                  coverPage(page);
                  // Sideways the toolbars take half the height. A tap brings them back.
                  if (landscape) prefs.setChromeHidden(true);
                }}
              />
            ) : null}
            {/* Search the Qur'an from where it is read — the one place it was
                missing until 2026-10-16. Fits as a fifth button: the heading
                still has room for a surah name and its juz at 34dp a button. */}
            <ToolButton
              icon="search-outline"
              caption={tr('nav.search')}
              a11y={tr('nav.search')}
              metrics={metrics}
              theme={t}
              onPress={() => router.push({ pathname: '/search', params: { tab: 'quran' } })}
            />
            {/* Translation takes the Index button's place: the index is still
                a tap on the surah name at the left of this bar, and a fifth
                button would squeeze the heading to nothing on a narrow phone. */}
            {translationOn ? (
              <ToolButton
                icon={trOpen ? 'language' : 'language-outline'}
                caption={tr('quran.translation')}
                a11y={tr('quran.translationA11y')}
                metrics={metrics}
                theme={t}
                onPress={() => {
                  void hapticSelect();
                  setTrOpen((v) => !v);
                }}
              />
            ) : (
              <ToolButton
                icon="list-outline"
                caption={tr('read.index')}
                a11y={tr('read.indexA11y')}
                metrics={metrics}
                theme={t}
                onPress={() => setIndexOpen(true)}
              />
            )}
          </View>
        </View>
      ) : null}

      {/* The tasmee' bar takes this one's place rather than stacking on it:
          two bars of buttons at the foot of a covered page is two bars too
          many. The page is still named in the top bar; which category the
          result will be filed under was decided before the cover went on, and
          the done sheet says so before anything is written. */}
      <AyahPopup ayah={popAyah} onChange={onPopAyahChange} onClose={() => setPopAyah(null)} />

      {panelOpen ? (
        <TranslationPanel
          pages={pagesOnScreen(page, dual)}
          height={panelH}
          bottom={barH.bottom}
          tall={trTall}
          onToggleTall={() => setTrTall((v) => !v)}
          onClose={() => setTrOpen(false)}
        />
      ) : null}

      {!prefs.chromeHidden && !tasmee ? (
        <View
          onLayout={onBarLayout('bottom')}
          style={[
            styles.bar,
            styles.barBottom,
            {
              backgroundColor: t.surface,
              borderTopColor: t.line,
              paddingBottom: insets.bottom + space.sm,
            },
          ]}>
          <View style={styles.status}>
            <Text style={[styles.pageNum, { color: t.text }]}>
              {dual ? pagesInSlotOf(page, true).join('-') : page}
              <Text style={{ color: t.textDim }}> / {TOTAL_PAGES}</Text>
            </Text>
            {/* Where reading is being filed. Always visible, always changeable —
                pages recording themselves into a category the user can't see is
                the one thing that would make the wall untrustworthy. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                recording
                  ? tr('read.recordingIntoA11y', { name: recording.name })
                  : tr('read.notRecordingA11y')
              }
              hitSlop={8}
              onPress={() => setPickerOpen(true)}
              style={({ pressed }) => [
                styles.recordChip,
                { borderColor: t.line, backgroundColor: t.surfaceAlt },
                pressed && styles.pressed,
              ]}>
              <View
                style={[
                  styles.recordDot,
                  recording
                    ? { backgroundColor: recording.color }
                    : { borderWidth: StyleSheet.hairlineWidth, borderColor: t.textDim },
                ]}
              />
              <Text
                style={[
                  styles.recordText,
                  { color: recording ? t.text : t.textDim },
                  // The name is the user's own, so it may be in Arabic — the one
                  // label in the reader that cannot assume the UI face.
                  recording ? nameStyle(recording.name, font.sm) : null,
                ]}
                numberOfLines={1}>
                {recording?.name ?? tr('read.notRecording')}
              </Text>
            </Pressable>
          </View>
          <View style={[styles.barRight, { gap: metrics.gap }]}>
            {/* Only while something is being recorded: a slip is a mark on a
                reading, and free reading has no reading to mark. */}
            {canSlip && recordingId !== null ? (
              <ToolButton
                icon="alert-circle-outline"
                caption={tr('slip.mark')}
                metrics={metrics}
                theme={t}
                a11y={tr('slip.a11y', { page })}
                onPress={() => {
                  // In a spread the reader's "current page" is the right-hand
                  // leaf, and that is where reading starts — but not necessarily
                  // where the stumble was. Ask, but only when there really are
                  // two answers.
                  const open = pagesOnScreen(page, dual);
                  if (open.length > 1) setSlipChoice(open);
                  else void slip(page);
                }}
              />
            ) : null}
            <ToolButton
              icon="create-outline"
              caption={tr('nav.log')}
              metrics={metrics}
              theme={t}
              a11y={tr('read.logA11y', { page })}
              // The page seeds the surah and, when the reader is recording, the
              // category too — so correcting the ayah is one question, not two.
              // In a spread that is the right-hand leaf, which is the one you
              // finish on reading right-to-left.
              onPress={() =>
                router.push(
                  `/log?page=${page}${recordingId === null ? '' : `&category=${recordingId}`}`,
                )
              }
            />
          </View>
        </View>
      ) : null}

      {/*
        The tasmee' bar — its own, above everything, and *not* behind the chrome
        toggle.

        The controls that move the cover cannot be allowed to auto-hide or be
        dismissed by a tap on the page: the whole interaction is "recite, then
        reveal", and a reveal button that has faded out mid-page turns a test
        into a puzzle about the app. So this bar stands whether or not the
        chrome does, and the reader's auto-hide is held off while it is up.
      */}
      {tasmee ? (
        <View
          onLayout={onBarLayout('tasmee')}
          style={[
            styles.tasmeeBar,
            // Sideways, one row: every row here is a line of the page.
            landscape && styles.tasmeeBarWide,
            {
              backgroundColor: t.surface,
              borderTopColor: t.gold,
              paddingBottom: insets.bottom + space.sm,
            },
          ]}>
          {/*
            One line of status and one row of controls — and that is the whole
            bar.

            It used to be four stacked rows: the line count, what had been
            recorded, a full-width Reveal, and three labelled buttons that
            wrapped onto a row of their own. Half the bar again in height, and
            the page pays for every bit of it — the page is laid out *between*
            the bars during tasmee' (see `pagerInset`), so a taller bar is a
            shorter page. Reported on device: *"the revealing card is so big it
            is blocking the verse — if I reveal I cannot even see the line
            afterwards."*

            What went: the recorded count merged into the status line, which
            already said the same number; the three secondary buttons lost their
            boxes and their labels. Slip keeps its words, because it is the one
            no icon would explain, and it rides in the status row's spare width
            for free. Cover and Stop are an icon each, next to the button they
            undo, their labels still on them for a screen reader.
          */}
          <View style={[styles.tasmeeStatus, landscape && styles.tasmeeStatusWide]}>
            {/*
              One line, clipped rather than wrapped: a bar that changes height
              between two reveals drags the page up and down under it.
            */}
            <Text
              // Green only where it is reporting something written down — the
              // instruction to recite is not a receipt.
              style={[
                styles.tasmeeLine,
                {
                color:
                  (booksLines && tasmee.revealed > 0) ||
                  (tasmeeFinished(tasmee) && recordingId !== null)
                    ? t.leaf
                    : t.text,
              },
              ]}
              numberOfLines={1}>
              {tasmeeFinished(tasmee)
                ? recordingId === null
                  ? tr('tasmee.needsCategory')
                  : tr('tasmee.logged', { page: tasmee.page })
                : tasmee.revealed === 0
                ? tr(wordSlipOn ? 'tasmee.coveredWords' : 'tasmee.covered')
                : /*
                    Where lines are what gets recorded, the recorded count *is*
                    the line count — one line said twice was the reason the bar
                    had two. See `bookLines`.
                  */
                  booksLines
                  ? tr('tasmee.recorded', { done: tasmee.revealed, total: TASMEE_LINES })
                  : tr('tasmee.lineOf', { line: tasmee.revealed, total: TASMEE_LINES })}
            </Text>
            {totalSlips(tasmee) > 0 ? (
              <Text style={[styles.tasmeeSlips, { color: t.ember }]}>
                {tr('tasmee.slipCount', { count: totalSlips(tasmee) })}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: tasmee.revealed === 0 }}
              disabled={tasmee.revealed === 0}
              hitSlop={10}
              onPress={() => {
                // Filed at once with the line just uncovered. See `slip`.
                void slip(tasmee.page);
              }}
              style={({ pressed }) => [
                styles.tasmeeSlip,
                { opacity: tasmee.revealed === 0 ? 0.35 : pressed ? 0.6 : 1 },
              ]}>
              <Ionicons name="alert-circle-outline" size={15} color={t.ember} />
              <Text style={[styles.tasmeeSlipLabel, { color: t.ember }]} numberOfLines={1}>
                {tr('tasmee.slipped')}
              </Text>
            </Pressable>
          </View>

          {tasmeeFinished(tasmee) ? (
            /*
              Asked after, not before: the page is logged and on screen, and
              how it went is optional. Turning the page moves on without an
              answer, and the next page arrives covered.
            */
            <View style={[styles.tasmeeRow, landscape && styles.tasmeeRowWide]}>
              {recordingId !== null && filed?.page === tasmee.page ? (
                <View style={styles.tasmeeRate}>
                  {(
                    [
                      { rating: 1, key: 'rate.weak' },
                      { rating: 2, key: 'rate.okay' },
                      { rating: 3, key: 'rate.solid' },
                    ] as const
                  ).map(({ rating, key }) => (
                    <Chip
                      key={rating}
                      label={tr(key)}
                      selected={filed.rating === rating}
                      a11y={tr('rate.a11y', { page: tasmee.page, rating: tr(key) })}
                      onPress={() => void rateFiled(rating, tr(key))}
                    />
                  ))}
                </View>
              ) : (
                <View style={styles.tasmeeRate} />
              )}
              {nextToRecite !== null ? (
                <Button
                  label={tr('tasmee.nextLeaf', { page: nextToRecite })}
                  icon="chevron-down"
                  onPress={() => {
                    void hapticSelect();
                    if (!onScreenNow.includes(nextToRecite)) {
                      // Only the current page reports its zoom, and the new one never will.
                      setZoomed(false);
                      goTo(nextToRecite);
                    }
                    coverPage(nextToRecite);
                  }}
                />
              ) : null}
              <IconButton
                icon="close"
                label={tr('tasmee.exit')}
                onPress={() => {
                  setReciting(false);
                  setTasmee(null);
                }}
              />
            </View>
          ) : (
          <View style={[styles.tasmeeRow, landscape && styles.tasmeeRowWide]}>
            {/* The one thing you came to do takes the whole row it is on, less
                the two icons; the icons are what you press to take it back. */}
            <View style={styles.tasmeeReveal}>
              <Button
                label={
                  tasmee.revealed === 0
                    ? tr('tasmee.revealFirst')
                    : tr('tasmee.reveal', { line: tasmee.revealed + 1 })
                }
                icon="chevron-down"
                onPress={() => {
                  const next = revealLine(tasmee);
                  setTasmee(next);
                  if (tasmeeFinished(next)) {
                    // The page is through, and the last line is shown before
                    // anything is asked: the cover stays on the page at the
                    // bottom, so nothing slides over line fifteen. The page is
                    // logged whole here, unasked — the bar then offers a
                    // verdict, which is optional. Not `bookLines`: fifteen lines
                    // of credit is exactly what a whole page must not become.
                    void hapticSaved();
                    void recordTasmee(next);
                    return;
                  }
                  void hapticSelect();
                  // What has been uncovered has been read. See `bookLines`.
                  void bookLines(next);
                }}
              />
            </View>
            <IconButton
              icon="chevron-up"
              label={tr('tasmee.cover')}
              disabled={tasmee.revealed === 0}
              onPress={coverLast}
            />
            <IconButton
              icon="close"
              label={tr('tasmee.exit')}
              onPress={() => {
                // The mode, not just this page's cover: Stop is the way out
                // of reciting, and a cover that came back on the next page
                // would make it the way out of nothing.
                setReciting(false);
                setTasmee(null);
              }}
            />
          </View>
          )}
        </View>
      ) : null}

      {/*
        The night wash, over the *whole* window.

        It used to sit inside each page image, which dimmed the mushaf and left
        the toolbars, the margins and the status bar at full brightness around
        it — a bright frame around a dark page, which defeats the point: the eye
        adapts to the brightest thing on screen, and that was no longer the page.
        One wash on top of everything is what "dim" was always taken to mean.

        Above the bars and below the confirmation pill, so a page that records
        itself at Dim 2 still announces it legibly. Non-interactive, so every
        button underneath still takes taps at their normal size.
      */}
      {dim > 0 ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${dim})` }]}
        />
      ) : null}

      {/* Sits above the bottom bar so it is visible whether the chrome is up or
          hidden — a page recorded while reading full-screen still has to say so. */}
      {flash ? (
        <FlashPill
          key={flash.text}
          text={flash.text}
          fresh={flash.fresh}
          // Above whichever bar is actually there — a pill tucked behind one is
          // a pill nobody sees. Measured rather than guessed: the tasmee' bar's
          // height depends on how long the status line runs in each language.
          bottom={
            tasmee
              ? barH.tasmee + space.sm
              : insets.bottom + (prefs.chromeHidden ? space.xl : 72)
          }
          action={flashAction}
          ask={tr('rate.ask')}
          rate={flash.rate && flash.receipt?.reviewIds.length ? ratingOptions : undefined}
        />
      ) : null}

      <CategoryPicker
        visible={pickerOpen}
        categories={categories ?? []}
        selectedId={recordingId}
        onSelect={(c) => setRecordingId(c.id)}
        // The way back out. Without it, the only way to stop recording into a
        // category was to leave the reader — which is how a session that started
        // as Sabaq went on claiming pages the user was only browsing.
        onStopRecording={() => {
          setRecordingId(null);
          offeredCategory.current = true;
        }}
        onClose={() => setPickerOpen(false)}
      />

      {/* Two leaves, one question. A plain sheet rather than a second row of
          buttons in the bar: it is asked rarely, and only ever in landscape,
          where there is room for it. */}
      <Modal
        visible={slipChoice !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSlipChoice(null)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('common.close')}
          style={styles.sheetBackdrop}
          onPress={() => setSlipChoice(null)}
        />
        {slipChoice ? (
          <View style={[styles.sheet, { backgroundColor: t.bar, borderColor: t.line }]}>
            <View style={styles.sheetHead}>
              <Ionicons name="alert-circle-outline" size={22} color={t.ember} />
              <Text style={[styles.sheetHeading, { color: t.ember }]}>{tr('slip.which')}</Text>
            </View>
            {slipChoice.map((p) => (
              <Button
                key={p}
                label={tr('common.page', { page: p })}
                variant="ghost"
                onPress={() => {
                  setSlipChoice(null);
                  void slip(p);
                }}
              />
            ))}
            <Button label={tr('common.cancel')} variant="ghost" onPress={() => setSlipChoice(null)} />
          </View>
        ) : null}
      </Modal>


      {/* The one interruption in the app, for the one moment that earns it. */}
      <RangeDoneSheet
        done={roundDone}
        onStartRound={() => void startRound()}
        onClose={() => setRoundDone(null)}
      />

      <MushafIndex
        visible={indexOpen}
        current={page}
        onClose={() => setIndexOpen(false)}
        onJump={goTo}
      />

      {MUSHAF_AVAILABLE_PAGES < TOTAL_PAGES ? (
        <View style={[styles.warn, { backgroundColor: t.ember }]}>
          <Text style={[styles.warnText, { color: t.onLeaf }]}>
            {tr('read.bundleWarning', {
              available: MUSHAF_AVAILABLE_PAGES,
              total: TOTAL_PAGES,
            })}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * "You have been through the whole range" — and the only question that follows.
 *
 * A sheet rather than a pill, because this is the one moment the reader has to
 * interrupt for. Finishing a range while reading used to be completely silent
 * here: the bar filled up on a screen the user was not looking at, and carrying
 * straight on recorded nothing, because every page was already logged to this
 * round. The user read that as pages going missing, and he was right to.
 *
 * Starting the round deletes nothing — it is a watermark on the review ids — so
 * the offer is made inline rather than behind a confirmation. Declining is a
 * real answer too: reading on is fine, it just does not count twice.
 */
function RangeDoneSheet({
  done,
  onStartRound,
  onClose,
}: {
  done: { name: string; round: number; total: number } | null;
  onStartRound: () => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const tr = useT();

  return (
    <Modal visible={done !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr('common.close')}
        style={styles.sheetBackdrop}
        onPress={onClose}
      />
      {done ? (
        <View style={[styles.sheet, { backgroundColor: t.bar, borderColor: t.line }]}>
          <View style={styles.sheetHead}>
            <Ionicons name="checkmark-circle" size={22} color={t.leaf} />
            <Text style={[styles.sheetHeading, { color: t.leaf }]}>{tr('read.rangeDone')}</Text>
          </View>
          <Body dim>
            {tr('read.rangeDoneBody', {
              name: done.name,
              count: done.total,
              round: done.round,
            })}
          </Body>
          <Button
            label={tr('tracking.startRound', { count: done.round + 1 })}
            icon="refresh-outline"
            onPress={onStartRound}
          />
          <Body dim>{tr('read.startRoundHere')}</Body>
          <Button label={tr('read.keepReading')} variant="ghost" onPress={onClose} />
        </View>
      ) : null}
    </Modal>
  );
}

/** "Page 11" or "Pages 10-11", for the confirmation. */
function pageWord(tr: ReturnType<typeof useT>, pages: number[]): string {
  return tr('read.pageWord', {
    count: pages.length,
    from: pages[0],
    to: pages[pages.length - 1],
  });
}

/** Identifies one logged page for the session's undo list. See `undone`. */
function undoKey(categoryId: number, date: string, page: number): string {
  return `${categoryId}:${date}:${page}`;
}

/**
 * The confirmation that a page has been recorded.
 *
 * The app's one piece of orchestrated motion, and it is here because this is the
 * one moment the app acts on its own: it settles from gold to green over a third
 * of a second — the frame handing something over to your own work, which is the
 * rule the whole palette follows. Everywhere else is still.
 *
 * Reduced motion is respected by skipping straight to the resting state; the
 * pill still appears, because it is information, not decoration.
 */
function FlashPill({
  text,
  fresh,
  bottom,
  action,
  ask,
  rate,
}: {
  text: string;
  fresh: boolean;
  bottom: number;
  /** The one thing the pill offers: taking the log back, or naming a category. */
  action?: { label: string; a11y: string; onPress: () => void };
  /** The question the three answers are answers to. */
  ask: string;
  /**
   * The three answers to "how did it go", or undefined to ask nothing.
   *
   * A second row under the text rather than three more buttons beside it. The
   * pill sits over the mushaf and is already carrying an Undo; four controls on
   * one line would be four targets too small to hit and a pill wide enough to
   * cover a line of the page.
   */
  rate?: { label: string; a11y: string; onPress: () => void }[];
}) {
  const t = useTheme();
  const settle = useRef(new Animated.Value(fresh ? 0 : 1)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
  }, []);

  useEffect(() => {
    if (!fresh) return;
    if (reduceMotion) {
      settle.setValue(1);
      return;
    }
    Animated.timing(settle, { toValue: 1, duration: 300, useNativeDriver: false }).start();
  }, [fresh, reduceMotion, settle]);

  const accent = fresh
    ? settle.interpolate({ inputRange: [0, 1], outputRange: [t.gold, t.leaf] })
    : t.line;

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[
        styles.flash,
        rate && rate.length > 0 ? styles.flashColumn : null,
        { bottom, backgroundColor: t.surface, borderColor: accent },
      ]}>
      <View style={styles.flashLine}>
        <Ionicons
          name={fresh ? 'checkmark-circle' : 'ellipse-outline'}
          size={16}
          color={fresh ? t.leaf : t.textDim}
        />
        <Text style={[styles.flashText, { color: fresh ? t.text : t.textDim }]}>{text}</Text>
        {action ? (
          // hitSlop rather than padding: the pill is small and sits over the page,
          // and growing it to hold a comfortable target would cover more mushaf.
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.a11y}
            hitSlop={12}
            onPress={action.onPress}
            style={({ pressed }) => pressed && styles.pressed}>
            <Text style={[styles.flashUndo, { color: t.gold }]}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>

      {rate?.length ? (
        <>
          {/* The three words are a scale, not three buttons — without the
              question above them, "Shaky / Okay / Solid" under a page number
              is a guess about what is being asked. */}
          <Text style={[styles.rateAsk, { color: t.textDim }]}>{ask}</Text>
          <View style={styles.rateRow}>
          {rate.map((r) => (
            <Pressable
              key={r.label}
              accessibilityRole="button"
              accessibilityLabel={r.a11y}
              onPress={r.onPress}
              style={({ pressed }) => [
                styles.rateChip,
                { borderColor: t.line, backgroundColor: t.surfaceAlt },
                pressed && styles.pressed,
              ]}>
              <Text style={[styles.rateText, { color: t.text }]}>{r.label}</Text>
            </Pressable>
          ))}
          </View>
        </>
      ) : null}
    </Animated.View>
  );
}

/**
 * One toolbar button, sized by the window class: a bare icon on a phone held
 * upright, icon plus caption once the screen is wide enough to say what it does.
 * Local to the reader rather than in the kit — the kit's IconButton is a fixed
 * 34dp square by design, and this needs to grow with the screen.
 */
function ToolButton({
  icon,
  caption,
  a11y,
  metrics,
  theme,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  caption: string;
  a11y: string;
  metrics: ReturnType<typeof toolbarMetrics>;
  theme: Theme;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.tool,
        {
          minWidth: metrics.button,
          minHeight: metrics.button,
          borderColor: theme.line,
          paddingHorizontal: metrics.labels ? space.sm : 0,
        },
        pressed && styles.pressed,
      ]}>
      <Ionicons name={icon} size={metrics.icon} color={theme.text} />
      {metrics.labels ? (
        <Text style={[styles.toolCaption, { color: theme.textDim }]} numberOfLines={1}>
          {caption}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tool: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toolCaption: { fontSize: 9, fontWeight: '600', letterSpacing: 0.3 },
  // No alignItems/justifyContent here: centring on the cross axis stops the
  // horizontal list from stretching to the container, so it sizes to content and
  // stops re-fitting when the screen rotates. Each cell does its own centring.
  pager: { flex: 1 },
  list: { flex: 1 },
  cell: { alignItems: 'center', justifyContent: 'center', height: '100%' },
  cellBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  scrollCell: { alignItems: 'center', justifyContent: 'center' },
  spine: { position: 'absolute', top: 0, bottom: 0, width: SPINE_W },
  spread: { flexDirection: 'row-reverse', alignItems: 'center' },
  /**
   * The bars float over the page rather than sitting in the layout. That is what
   * lets the mushaf have the whole screen — a bar that occupies height makes every
   * page permanently shorter — and it gives the buttons a full-width row of their
   * own instead of competing with the page for space.
   */
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  barTop: { top: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  barBottom: { bottom: 0, borderTopWidth: StyleSheet.hairlineWidth },
  tasmeeBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 2,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.sm,
  },
  tasmeeBarWide: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingTop: space.sm },
  tasmeeStatusWide: { flex: 2 },
  tasmeeRowWide: { flex: 3 },
  tasmeeStatus: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  // Shrinks and clips before anything else in the row does: the slip control
  // beside it is a button, and a button that has been squeezed to nothing
  // cannot be pressed.
  tasmeeLine: { fontSize: font.sm, fontWeight: '600', flexShrink: 1, flexGrow: 1 },
  tasmeeSlips: { fontSize: font.xs, fontWeight: '700' },
  // Wordy where an icon would not do, but borderless — it is a footnote to the
  // status line, not a third button competing with the two below it.
  tasmeeSlip: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexShrink: 0 },
  tasmeeSlipLabel: { fontSize: font.xs, fontWeight: '700' },
  tasmeeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tasmeeReveal: { flex: 1 },
  tasmeeRate: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  // minWidth 0 lets the text actually shrink inside a flex row; without it flex
  // children refuse to go below their content width and overflow instead.
  headingBtn: { flex: 1, minWidth: 0, gap: 2 },
  heading: {
    fontSize: font.xs,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  subheading: { fontSize: font.xs },
  // `flexShrink: 1` rather than 0: the buttons grow with their captions in the
  // languages that need longer ones, and a row that refuses to shrink pushes
  // the page number off the edge instead of tightening. The tools have their
  // own `minWidth`, so shrinking tightens the gaps and the padding first.
  barRight: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexShrink: 1 },
  // minWidth 0 so a long category name shrinks the chip instead of pushing the
  // Log button off the edge.
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flex: 1, minWidth: 0 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth },
  pageNum: { fontSize: font.md, fontWeight: '700', fontFamily: fonts.mono, flexShrink: 0 },
  recordChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    flexShrink: 1,
    minWidth: 0,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
  },
  recordDot: { width: 8, height: 8, borderRadius: 4 },
  recordText: { fontSize: font.xs, fontWeight: '600', flexShrink: 1, letterSpacing: 0.4 },
  flash: {
    position: 'absolute',
    alignSelf: 'center',
    // The pill now carries whole sentences — "Sabaq ends at page 21, 3 still to
    // read" — and an absolutely positioned row will happily run off both edges.
    maxWidth: '92%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  // With a rating row the pill becomes two stacked lines, and the pill shape
  // stops fitting — a radius meant for one line of text reads as a lozenge
  // around two.
  flashColumn: { flexDirection: 'column', alignItems: 'stretch', borderRadius: radius.lg },
  flashLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flashText: { fontSize: font.sm, fontWeight: '600', flexShrink: 1 },
  rateAsk: { fontSize: font.xs },
  rateRow: { flexDirection: 'row', gap: space.xs, justifyContent: 'center' },
  rateChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
  },
  rateText: { fontSize: font.xs, fontWeight: '700' },
  sheetBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#00000088',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: space.md,
    padding: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  sheetHeading: { fontSize: font.xl, fontWeight: '700' },
  flashUndo: { fontSize: font.sm, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  pressed: { opacity: 0.6 },
  warn: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: space.sm },
  warnText: { fontSize: font.xs, textAlign: 'center', fontWeight: '600' },
});
