import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { activeCategoriesQuery } from '@/db/categories';
import {
  clearLinesOnly,
  clearLoggedData,
  countInScope,
  linePagesInScope,
  loggedDataCounts,
  loggedPageCounts,
  type BookmarkFallout,
  type ClearScope,
} from '@/db/reset';
import { formatSpans } from '@/lib/bookmark';
import { LINES_PER_PAGE } from '@/lib/target';
import { today } from '@/state/devClock';
import { VISIONS } from '@/db/schema';
import { TOTAL_JUZ, TOTAL_PAGES, juzOfPage, pageRange, pagesOfJuz } from '@/lib/mushaf';
import { useT } from '@/state/langPrefs';
import { VISION_LABEL } from '@/state/visionPrefs';
import { font, space, useTheme } from '@/theme';
import { Body, Button, Card, Chip, Field, Label, SectionHeader } from '@/ui/kit';
import { JuzGrid, type TileStyle } from '@/ui/JuzGrid';
import { Screen } from '@/ui/Screen';

type PageScope = 'all' | 'juz' | 'range' | 'pick';

/**
 * Clearing logged data, scoped.
 *
 * The design rule here is that you never press a destructive button without
 * knowing its blast radius: the scope is stated in words, the exact number of
 * reviews and pages is counted live from the database before you commit, and the
 * button itself is disabled when the scope would delete nothing.
 */
export default function ResetScreen() {
  const t = useTheme();
  const tr = useT();
  const router = useRouter();
  const { data: categories } = useLiveQuery(activeCategoriesQuery);

  const [totals, setTotals] = useState<{ reviews: number; pages: number } | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  /**
   * Which time through the range this screen is talking about.
   *
   * Only asked once a round has actually turned — before that the two answers
   * are the same rows, and a choice with one outcome is a question that should
   * not be put. `'current'` is the default wherever it is offered, because the
   * wall painting a finished round as this one is exactly what sent the user
   * here: "it shows that i have read it all but infact i have read it in 1
   * round not in second round".
   */
  const [rounds, setRounds] = useState<'all' | 'current'>('current');
  const [pageScope, setPageScope] = useState<PageScope>('all');
  const [juzSel, setJuzSel] = useState<readonly number[]>([]);
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [picked, setPicked] = useState<readonly number[]>([]);
  const [preview, setPreview] = useState<{ reviews: number; pages: number } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [logged, setLogged] = useState<ReadonlyMap<number, number>>(new Map());
  /** Pages part-read, with their lines — see `linePagesInScope`. */
  const [lineMap, setLineMap] = useState<ReadonlyMap<number, number>>(new Map());
  /** Whole pages (their reviews and any lines), or the lines alone. */
  const [what, setWhat] = useState<'pages' | 'lines'>('pages');
  const [busy, setBusy] = useState(false);

  const refreshTotals = useCallback(() => {
    void loggedDataCounts().then(setTotals);
  }, []);
  useEffect(refreshTotals, [refreshTotals]);

  /**
   * Whether the round question is worth asking at all.
   *
   * Only when something in play has been round its range more than once —
   * otherwise "this round" and "everything" name the same rows, and offering
   * both would be inventing a decision. When it is not asked the scope is
   * `'all'`, which is what every caller of this screen meant before rounds
   * reached it.
   */
  const rounded = useMemo(() => {
    const list =
      categoryId === null
        ? (categories ?? [])
        : (categories ?? []).filter((c) => c.id === categoryId);
    return list.some((c) => c.round > 1);
  }, [categories, categoryId]);
  const roundScope: 'all' | 'current' = rounded ? rounds : 'all';

  /**
   * Which pages actually hold reviews, for the category and round in play.
   *
   * The half this screen never had. Every selector on it asks you to point at
   * data — thirty juz chips, a page range, a wall of 604 tiles — and until now
   * none of them showed where any of it was, so an untouched selector reading
   * "0 reviews" was indistinguishable from a broken query.
   */
  useEffect(() => {
    let live = true;
    void loggedPageCounts(categoryId, roundScope).then((m) => {
      if (live) setLogged(m);
    });
    void linePagesInScope({ categoryId }).then((m) => {
      if (live) setLineMap(m);
    });
    return () => {
      live = false;
    };
  }, [categoryId, roundScope, totals]);

  const juzLogged = useMemo(
    () =>
      Array.from({ length: TOTAL_JUZ }, (_, i) => pagesOfJuz(i + 1).filter((p) => logged.has(p)).length),
    [logged],
  );

  /** The pages the current selection means, or null for "every page". */
  const pages = useMemo<number[] | null>(() => {
    if (pageScope === 'all') return null;
    if (pageScope === 'juz') return juzSel.flatMap((j) => pagesOfJuz(j));
    if (pageScope === 'pick') return [...picked];
    // Blank means what the placeholder says it means. Requiring both boxes made
    // a half-typed range silently select nothing while the hints read "1" and
    // "604" — the same trap as a placeholder that looks like a value.
    const from = fromText === '' ? 1 : Number(fromText);
    const to = toText === '' ? TOTAL_PAGES : Number(toText);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 1 || to < 1) return [];
    return pageRange(from, to);
  }, [pageScope, juzSel, picked, fromText, toText]);

  const scope: ClearScope = useMemo(
    () => ({ categoryId, pages, rounds: roundScope }),
    [categoryId, pages, roundScope],
  );

  // Counted from the database rather than guessed, and re-counted whenever the
  // scope changes, so the number on screen is always the number that will go.
  useEffect(() => {
    let live = true;
    setPreviewError(null);
    if (pages !== null && pages.length === 0) {
      setPreview({ reviews: 0, pages: 0 });
      return;
    }
    void countInScope(scope)
      .then((c) => {
        if (live) setPreview(c);
      })
      // Without this a failed count looked exactly like an empty one, which is
      // the difference between "nothing here" and "nothing worked".
      .catch((err: unknown) => {
        if (!live) return;
        setPreview(null);
        setPreviewError(String(err));
      });
    return () => {
      live = false;
    };
  }, [scope, pages, totals]);

  const chosen = categoryId === null ? null : categories?.find((c) => c.id === categoryId);
  // Named with its side, for the same reason the chips are grouped by it: two
  // categories may share a name, and this line is the last thing read before a
  // delete.
  const categoryName =
    categoryId === null
      ? tr('reset.allCategories')
      : chosen
        ? `${chosen.name} · ${tr(VISION_LABEL[chosen.vision])}`
        : '';
  /** True while a narrowed scope has yet to be pointed at anything. */
  const noSelection = pages !== null && pages.length === 0;
  const pagesLabel =
    pages === null
      ? tr('reset.allSixHundred', { count: TOTAL_PAGES })
      : noSelection
        ? tr('reset.nothingSelected')
        : tr('reset.pageCount', { count: pages.length });

  /** How many of the selected pages have anything on them at all. */
  const selectedLogged =
    pages === null ? logged.size : pages.filter((p) => logged.has(p)).length;

  /** Lines part-read on the selected pages, and how many pages carry them. */
  const selLines = useMemo(() => {
    let lines = 0;
    let pagesWith = 0;
    for (const [page, n] of lineMap) {
      if (pages !== null && !pages.includes(page)) continue;
      lines += n;
      pagesWith++;
    }
    return { lines, pages: pagesWith };
  }, [lineMap, pages]);
  /** The pages that actually hold something, as ranges — the names of what goes. */
  const goingPages = useMemo(() => {
    const has = (p: number) => (what === 'lines' ? lineMap.has(p) : logged.has(p) || lineMap.has(p));
    const all = pages === null ? [...new Set([...logged.keys(), ...lineMap.keys()])] : pages;
    return all.filter(has);
  }, [pages, logged, lineMap, what]);

  const nothingToDo =
    what === 'lines' ? selLines.lines === 0 : (!preview || preview.reviews === 0) && selLines.lines === 0;
  const prompt = !noSelection
    ? null
    : tr(
        pageScope === 'juz'
          ? 'reset.promptJuz'
          : pageScope === 'pick'
            ? 'reset.promptWall'
            : 'reset.promptRange',
      );

  const doClear = () => {
    Alert.alert(
      tr('reset.confirmTitle'),
      what === 'lines'
        ? tr('reset.confirmLines', { count: selLines.lines, pages: formatSpans(goingPages) })
        : tr('reset.confirmBody', {
        reviews: tr('reset.clearedReviews', { count: preview?.reviews ?? 0 }),
        pages: tr('reset.pageCount', { count: preview?.pages ?? 0 }),
        category: categoryName,
        scope:
          pagesLabel +
          (rounded
            ? ` · ${tr(roundScope === 'current' ? 'reset.thisRound' : 'reset.everyRound')}`
            : ''),
      }),
      [
        { text: tr('common.cancel'), style: 'cancel' },
        {
          text: tr('reset.clear'),
          style: 'destructive',
          onPress: () => {
            setBusy(true);
            if (what === 'lines') {
              void clearLinesOnly(scope, today())
                .then(() => {
                  setPicked([]);
                  setJuzSel([]);
                  refreshTotals();
                  Alert.alert(tr('reset.cleared'), tr('reset.linesCleared', { count: selLines.lines }));
                })
                .catch((err: unknown) => Alert.alert(tr('reset.couldNotClear'), String(err)))
                .finally(() => setBusy(false));
              return;
            }
            void clearLoggedData(scope)
              .then(({ deleted, bookmarks }) => {
                // The selection pointed at rows that no longer exist. Left
                // standing it kept painting those tiles ember — the screen
                // looking exactly as it did before the clear, which is what made
                // this need a trip out and back before it appeared to work.
                setPicked([]);
                setJuzSel([]);
                refreshTotals();
                Alert.alert(
                  tr('reset.cleared'),
                  tr('reset.clearedBody', {
                    count: tr('reset.clearedReviews', { count: deleted }),
                  }) + bookmarkNote(bookmarks, categories ?? [], tr),
                );
              })
              .catch((err: unknown) => Alert.alert(tr('reset.couldNotClear'), String(err)))
              .finally(() => setBusy(false));
          },
        },
      ],
    );
  };

  /**
   * Three states, where there used to be two.
   *
   * Picked is ember, because it is about to go. A page you have logged but not
   * picked is drawn in leaf — the wall's own "this is your reading" colour — so
   * the grid shows what there is to clear *before* you start selecting. A page
   * with nothing on it stays an outline. Without the middle state this wall was
   * blank on arrival and you were being asked to aim at data you could not see.
   */
  const tileStyle = (page: number): TileStyle => {
    if (picked.includes(page)) return { fill: t.ember };
    if (logged.has(page) && what === 'pages') return { fill: t.leaf };
    const lines = lineMap.get(page);
    // Part-read: filled from the top by its lines, as the Tracking board draws it.
    if (lines) return { fill: t.tileEmpty, border: t.tileEmptyLine, part: lines / LINES_PER_PAGE, partFill: t.leaf };
    return { fill: t.tileEmpty, border: t.tileEmptyLine };
  };

  const togglePage = (page: number) =>
    setPicked((prev) => (prev.includes(page) ? prev.filter((p) => p !== page) : [...prev, page]));

  const toggleJuzPages = (juz: number) => {
    const inJuz = pagesOfJuz(juz);
    setPicked((prev) =>
      inJuz.every((p) => prev.includes(p))
        ? prev.filter((p) => !inJuz.includes(p))
        : [...new Set([...prev, ...inJuz])],
    );
  };

  return (
    <Screen>
      <SectionHeader>{tr('reset.storedNow')}</SectionHeader>
      <Card>
        <Count value={totals?.reviews} label={tr('reset.reviewsLogged')} />
        <Count value={totals?.pages} label={tr('reset.pagesScheduled')} />
      </Card>

      <Body dim>
        {tr('reset.cannotUndo')}
        <Text style={{ color: t.leaf, fontWeight: '600' }} onPress={() => router.push('/settings/backup')}>
          {tr('reset.exportFirst')}
        </Text>
        {tr('reset.exportFirstTail')}
      </Body>

      {/*
        Grouped by side, not one flat row.

        Seeing and Memory keep separate lists everywhere else in the app, and a
        "Sabaq" under each is two independent categories with their own pages.
        Run together here they arrived as two identical chips with nothing to
        tell them apart — so a Seeing category was either invisible among its
        Memory twins or picked by accident. Each side is now named above its own
        chips, and a side with nothing under it is left out rather than shown
        empty.
      */}
      <SectionHeader>{tr('reset.whichCategory')}</SectionHeader>
      <View style={styles.chips}>
        <Chip label={tr('reset.all')} selected={categoryId === null} onPress={() => setCategoryId(null)} />
      </View>
      {VISIONS.map((v) => {
        const side = (categories ?? []).filter((c) => c.vision === v);
        if (!side.length) return null;
        return (
          <View key={v} style={styles.visionGroup}>
            <Label>{tr(VISION_LABEL[v])}</Label>
            <View style={styles.chips}>
              {side.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  color={c.color}
                  selected={categoryId === c.id}
                  onPress={() => setCategoryId(c.id)}
                />
              ))}
            </View>
          </View>
        );
      })}

      {/* Which time through the range. See `rounds`: the tiles, the counts and
          the delete all follow this, so the wall can never claim a finished
          round as the current one. */}
      {rounded ? (
        <>
          <SectionHeader>{tr('reset.whichRound')}</SectionHeader>
          <View style={styles.chips}>
            <Chip
              label={tr('reset.thisRound')}
              selected={rounds === 'current'}
              onPress={() => setRounds('current')}
            />
            <Chip
              label={tr('reset.everyRound')}
              selected={rounds === 'all'}
              onPress={() => setRounds('all')}
            />
          </View>
          <Body dim>
            {tr(rounds === 'current' ? 'reset.thisRoundHint' : 'reset.everyRoundHint')}
          </Body>
        </>
      ) : null}

      <SectionHeader>{tr('reset.whichPages')}</SectionHeader>
      <View style={styles.chips}>
        <Chip label={tr('reset.allPages')} selected={pageScope === 'all'} onPress={() => setPageScope('all')} />
        <Chip label={tr('reset.byJuz')} selected={pageScope === 'juz'} onPress={() => setPageScope('juz')} />
        <Chip label={tr('reset.range')} selected={pageScope === 'range'} onPress={() => setPageScope('range')} />
        <Chip label={tr('reset.pickOnWall')} selected={pageScope === 'pick'} onPress={() => setPageScope('pick')} />
      </View>

      {/* Whole pages, or only the lines of pages part-read — "clear by lines". */}
      <SectionHeader>{tr('reset.whatKind')}</SectionHeader>
      <View style={styles.chips}>
        <Chip label={tr('reset.wholePages')} selected={what === 'pages'} onPress={() => setWhat('pages')} />
        <Chip label={tr('reset.linesOnly')} selected={what === 'lines'} onPress={() => setWhat('lines')} />
      </View>
      <Body dim>{tr(what === 'lines' ? 'reset.linesOnlyHint' : 'reset.wholePagesHint')}</Body>

      {pageScope === 'juz' ? (
        <>
          {/* The count is the point: thirty bare numbers told you nothing about
              which juz had anything in them. */}
          <View style={styles.juzGrid}>
            {Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).map((j) => {
              const on = juzSel.includes(j);
              const n = juzLogged[j - 1];
              return (
                <View key={j} style={n === 0 && styles.faded}>
                  <Chip
                    label={n === 0 ? `${j}` : `${j} · ${n}p`}
                    selected={on}
                    color={t.ember}
                    onPress={() =>
                      setJuzSel((prev) => (on ? prev.filter((x) => x !== j) : [...prev, j]))
                    }
                  />
                </View>
              );
            })}
          </View>
          <View style={styles.chips}>
            <Chip
              label={tr('reset.everyJuzWithData')}
              selected={false}
              onPress={() =>
                setJuzSel(
                  Array.from({ length: TOTAL_JUZ }, (_, i) => i + 1).filter((j) => juzLogged[j - 1] > 0),
                )
              }
            />
            {juzSel.length ? (
              <Chip label={tr('reset.clearSelection')} selected={false} onPress={() => setJuzSel([])} />
            ) : null}
          </View>
        </>
      ) : null}

      {pageScope === 'range' ? (
        <>
          <View style={styles.range}>
            <View style={styles.rangeField}>
              <Field
                label={tr('reset.fromPage')}
                value={fromText}
                onChangeText={(v) => setFromText(v.replace(/[^0-9]/g, ''))}
                placeholder="1"
                keyboardType="number-pad"
                maxLength={3}
              />
            </View>
            <View style={styles.rangeField}>
              <Field
                label={tr('reset.toPage')}
                value={toText}
                onChangeText={(v) => setToText(v.replace(/[^0-9]/g, ''))}
                placeholder={String(TOTAL_PAGES)}
                keyboardType="number-pad"
                maxLength={3}
              />
            </View>
          </View>
          <Body dim>{tr('reset.blankHint')}</Body>
        </>
      ) : null}

      {pageScope === 'pick' ? (
        <Card>
          <Label>{tr('reset.wallHint')}</Label>
          <Body dim>{tr('reset.wallLegend', { category: categoryName })}</Body>
          <JuzGrid
            strips
            pageNumbers
            tileStyle={tileStyle}
            onPressPage={togglePage}
            onPressJuz={toggleJuzPages}
            rowLabel={(juz) => {
              const inJuz = pagesOfJuz(juz);
              const n = inJuz.filter((p) => picked.includes(p)).length;
              const has = inJuz.filter((p) => (what === 'lines' ? lineMap.has(p) : logged.has(p) || lineMap.has(p))).length;
              if (!has && !n) return undefined;
              return `${n}/${has}`;
            }}
          />
          <View style={styles.chips}>
            <Chip
              label={tr('reset.selectEveryLogged')}
              selected={false}
              onPress={() =>
                setPicked(
                  [...new Set(what === 'lines' ? [...lineMap.keys()] : [...logged.keys(), ...lineMap.keys()])].sort((a, b) => a - b),
                )
              }
            />
            {picked.length ? (
              <Chip label={tr('reset.clearSelection')} selected={false} onPress={() => setPicked([])} />
            ) : null}
          </View>
        </Card>
      ) : null}

      <SectionHeader>{tr('reset.whatWillGo')}</SectionHeader>
      <Card>
        <Text style={[styles.scope, { color: t.text }]}>
          {categoryName} · {pagesLabel}
          {rounded ? ` · ${tr(roundScope === 'current' ? 'reset.thisRound' : 'reset.everyRound')}` : ''}
        </Text>
        {what === 'lines' ? (
          <Text style={[styles.previewValue, { color: nothingToDo ? t.textDim : t.ember }]}>
            {selLines.lines}
            <Text style={[styles.previewUnit, { color: t.textDim }]}>
              {tr('reset.linesOnPages', { pages: tr('reset.pageCount', { count: selLines.pages }) })}
            </Text>
          </Text>
        ) : (
          <>
            <Text style={[styles.previewValue, { color: nothingToDo ? t.textDim : t.ember }]}>
              {preview ? preview.reviews : '—'}
              <Text style={[styles.previewUnit, { color: t.textDim }]}>
                {tr('reset.reviewsOnPages', {
                  pages: tr('reset.pageCount', { count: preview?.pages ?? 0 }),
                })}
              </Text>
            </Text>
            {selLines.lines ? (
              <Text style={[styles.pageList, { color: t.textDim }]}>
                {tr('reset.plusLines', { count: selLines.lines, pages: tr('reset.pageCount', { count: selLines.pages }) })}
              </Text>
            ) : null}
          </>
        )}
        {/* The page numbers themselves, always — not only for a short selection. */}
        {goingPages.length ? (
          <Text style={[styles.pageNumbers, { color: t.text }]}>
            {tr('reset.pagesNamed', { list: formatSpans(goingPages) })}
          </Text>
        ) : null}
        {previewError ? (
          <Text style={[styles.pageList, { color: t.ember }]}>
            {tr('reset.countFailed', { error: previewError })}
          </Text>
        ) : prompt ? (
          <Text style={[styles.pageList, { color: t.textDim }]}>{prompt}</Text>
        ) : (
          <Text style={[styles.pageList, { color: t.textDim }]}>
            {tr('reset.selectedLogged', {
              logged: selectedLogged,
              total: pages === null ? TOTAL_PAGES : pages.length,
            })}
            {pages !== null && pages.length > 0
              ? tr('reset.juzList', { list: [...new Set(pages.map(juzOfPage))].join(', ') })
              : ''}

          </Text>
        )}
        <Button
          label={tr(
            noSelection
              ? 'reset.buttonNothingSelected'
              : nothingToDo
                ? 'reset.buttonNothingLogged'
                : 'reset.buttonClear',
          )}
          icon="trash-outline"
          variant="danger"
          disabled={busy || nothingToDo}
          onPress={doClear}
        />
      </Card>

      <Text style={[styles.foot, { color: t.textDim }]}>{tr('reset.foot')}</Text>
    </Screen>
  );
}

/**
 * What the clear did to the places you were reading from.
 *
 * Worth a sentence rather than silence: clearing a page you had stopped on moves
 * that category's bookmark, and Today's card is where the user will next look
 * for it. A bookmark left standing is named too — the ayah on it was typed by
 * hand, and there is nothing in `reviews` to recompute it from.
 */
function bookmarkNote(
  bookmarks: BookmarkFallout,
  categories: readonly { id: number; name: string }[],
  tr: ReturnType<typeof useT>,
): string {
  const name = (id: number) => categories.find((c) => c.id === id)?.name ?? '—';
  const parts: string[] = [];
  for (const { categoryId, page } of bookmarks.moved) {
    parts.push(
      page === null
        ? tr('reset.bookmarkEmptied', { name: name(categoryId) })
        : tr('reset.bookmarkMoved', { name: name(categoryId), page }),
    );
  }
  if (bookmarks.kept.length) {
    parts.push(tr('reset.bookmarkKept', { names: bookmarks.kept.map(name).join(', ') }));
  }
  return parts.length ? `\n\n${parts.join('\n')}` : '';
}

function Count({ value, label }: { value?: number; label: string }) {
  const t = useTheme();
  return (
    <View style={styles.count}>
      <Text style={[styles.countValue, { color: t.text }]}>{value ?? '—'}</Text>
      <Text style={[styles.countLabel, { color: t.textDim }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  visionGroup: { gap: space.sm, marginTop: space.md },
  juzGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm },
  /** A juz with nothing logged is still tappable — just visibly not worth it. */
  faded: { opacity: 0.4 },
  range: { flexDirection: 'row', gap: space.md },
  rangeField: { flex: 1 },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  countValue: { fontSize: font.lg, fontWeight: '700', minWidth: 42 },
  countLabel: { fontSize: font.sm },
  scope: { fontSize: font.sm, fontWeight: '600' },
  previewValue: { fontSize: font.xxl, fontWeight: '700' },
  previewUnit: { fontSize: font.sm, fontWeight: '400' },
  pageList: { fontSize: font.xs, lineHeight: font.md + 2 },
  pageNumbers: { fontSize: font.sm, fontWeight: '600', fontVariant: ['tabular-nums'] },
  foot: { fontSize: font.xs, lineHeight: font.md + 4, marginTop: space.md },
});
