import { Ionicons } from '@expo/vector-icons';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { moveBookmark, moveBookmarkToPage } from '@/db/bookmark';
import { activeCategoriesQuery } from '@/db/categories';
import { logPageSpan } from '@/db/reading';
import { queueReminderSync } from '@/db/reminders';
import { VISIONS } from '@/db/schema';
import { pagesCovered } from '@/lib/bookmark';
import { addDays } from '@/lib/dates';
import { hapticRejected, hapticSaved, hapticSelect } from '@/lib/haptics';
import { type Key } from '@/lib/i18n';
import { isValidPage, pageInfo, pageLabel, TOTAL_PAGES } from '@/lib/mushaf';
import { ayahCount, isValidAyah, pageOfAyah, primarySurah, SURAHS } from '@/lib/mushafNav';
import { today } from '@/state/devClock';
import { useT } from '@/state/langPrefs';
import { VISION_LABEL } from '@/state/visionPrefs';
import { font, panel, radius, space, useTheme } from '@/theme';
import { Arabic, Body, Button, Chip, Label, nameStyle, NumberPad, SwitchRow } from '@/ui/kit';

/**
 * Logging, which is one question — **where did you stop?** — asked whichever
 * way round the user is holding the answer.
 *
 * **By ayah**: pick the surah, key in the ayah. The exact answer, and the only
 * one that can say you stopped halfway down a page.
 *
 * **By page**: key in the page number. This is what people actually say to
 * themselves — "I read up to page 40" — and the sheet used to have no way to
 * hear it, so anyone thinking in pages had to find which surah and ayah page 40
 * happened to end on before they could log the reading they had just done.
 *
 * Either way it is one bookmark and the pages behind it; no rating, no
 * seeing/memory toggle — the category already knows which side it is on.
 *
 * **Several pages** is the third answer, and a different question: *which
 * pages did you read?* A stretch anywhere — a gap in the middle of a range —
 * logged without pulling the bookmark back to it. See `logPageSpan`.
 *
 * Opened as /log?category=3, optionally with &page=40 from the reader.
 */
export default function LogSheet() {
  const params = useLocalSearchParams<{ category?: string; page?: string }>();
  const router = useRouter();
  const t = useTheme();
  const tr = useT();

  const { data: categories } = useLiveQuery(activeCategoriesQuery);
  const paramCategory = params.category ? Number(params.category) : null;
  // The reader knows the page but not which category it is for, so it opens
  // without one and the sheet asks.
  const [chosen, setChosen] = useState<number | null>(null);
  const categoryId = chosen ?? paramCategory;
  const category = categories?.find((c) => c.id === categoryId);
  /**
   * Whether the category question is being asked again.
   *
   * It used to be asked once, and only when the sheet opened without one — so
   * arriving from the reader while it was recording into Sabaq, or from a card
   * on Today, left the category as a line of grey text with no way to change
   * it. The wrong category is the one mistake this sheet can make that the user
   * cannot see afterwards, so the line is a button.
   */
  const [asking, setAsking] = useState(false);

  // Coming from the reader, the page names the surah — nearly always the one the
  // user means, and one tap saved.
  const pageSurah = params.page ? primarySurah(Number(params.page))?.id : undefined;

  /**
   * Which way the question is being answered.
   *
   * Ayah stays the default: it is the more precise of the two, and it is what
   * the reader's own Log button is for. The page pad is one tap away, and the
   * choice is remembered for as long as the sheet is open.
   */
  const [by, setBy] = useState<'ayah' | 'page' | 'span'>('ayah');
  const [pageText, setPageText] = useState(params.page ?? '');
  // The stretch, and which end of it the one pad is typing — two pads would
  // not fit on a phone above the Save button.
  const [fromText, setFromText] = useState(params.page ?? '');
  const [toText, setToText] = useState('');
  const [end, setEnd] = useState<'from' | 'to'>(params.page ? 'to' : 'from');

  // Reopen on the bookmark's own surah: the next ayah is nearly always in the
  // same surah as the last one, so this is one tap saved almost every time.
  const [surah, setSurah] = useState<number | null>(null);
  const [ayahText, setAyahText] = useState('');
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // On by default: someone filling in a gap has usually read the gap.
  const [sweep, setSweep] = useState(true);
  /**
   * When this was read: today, yesterday, or on some earlier day nobody
   * recorded.
   *
   * Asked because they are different facts and the app had no way to hear the
   * last two: everything typed in was today's reading, so writing down a month
   * already read made the plan card announce "Read today: 148 pages · 108
   * ahead" to someone who reads forty a day (reported on device, 2026-10-10).
   *
   * Yesterday is its own answer, not a kind of "earlier". The commonest case is
   * last night's reading written down this morning, and "earlier" pages pay no
   * day's target — so filed that way, a day that was kept would show up the
   * next morning as pages behind. Yesterday's pages are simply dated yesterday.
   * See `reviews.earlier`.
   */
  const [when, setWhen] = useState<'today' | 'yesterday' | 'earlier'>('today');

  const surahId = surah ?? pageSurah ?? category?.bookmarkSurah ?? null;
  const entry = useMemo(() => SURAHS.find((s) => s.id === surahId), [surahId]);
  const ayah = Number(ayahText);
  const ayahValid = surahId !== null && ayahText !== '' && isValidAyah(surahId, ayah);
  const typedPage = Number(pageText);
  const pageValid = pageText !== '' && isValidPage(typedPage);
  const spanFrom = Number(fromText);
  const spanTo = Number(toText);
  const spanValid =
    fromText !== '' && toText !== '' && isValidPage(spanFrom) && isValidPage(spanTo);
  const spanSize = spanValid ? Math.abs(spanTo - spanFrom) + 1 : 0;
  const valid = by === 'ayah' ? ayahValid : by === 'page' ? pageValid : spanValid;

  /**
   * The page the answer lands on, whichever way it was given.
   *
   * In page mode this is the number the user typed and nothing else — see
   * `moveBookmarkToPage` for why resolving it through the page's last ayah and
   * back would land a page early.
   */
  const page = by === 'ayah' ? (ayahValid ? pageOfAyah(surahId!, ayah) : undefined)
    : by === 'page' && pageValid ? typedPage : undefined;

  /** The surahs printed on the typed page, for the preview. */
  const onPage = useMemo(
    () => (pageValid ? (pageInfo(typedPage)?.surahs ?? []) : []),
    [pageValid, typedPage],
  );

  /**
   * The pages between the old bookmark and this one.
   *
   * Asked about rather than assumed. Reading in the app now records each page as
   * you actually read it, so filling in a gap is a claim about work done
   * elsewhere — on paper, in salah — and only the user knows whether that is
   * true. Offered only when it would cover more than the page itself.
   */
  const gap = useMemo(
    () => (page === undefined ? [] : pagesCovered(category?.bookmarkPage ?? null, page)),
    [category?.bookmarkPage, page],
  );
  const canSweep = gap.length > 1;

  async function save() {
    if (!valid || !category) return;
    setSaving(true);
    setError(null);
    const earlier = when === 'earlier';
    const date = when === 'yesterday' ? addDays(today(), -1) : undefined;
    try {
      if (by === 'span') {
        await logPageSpan({ categoryId: category.id, from: spanFrom, to: spanTo, date, earlier });
      } else if (by === 'page') {
        await moveBookmarkToPage({
          categoryId: category.id,
          page: typedPage,
          sweep: canSweep ? sweep : false,
          date,
          earlier,
        });
      } else {
        if (surahId === null) return;
        await moveBookmark({
          categoryId: category.id,
          surah: surahId,
          ayah,
          sweep: canSweep ? sweep : false,
          date,
          earlier,
        });
      }
      /*
       * Logging by hand settles the day exactly as reading in the app does, and
       * today's reminder has to come out of the queue for it.
       *
       * The reader has always done this; this sheet never did, so pages entered
       * from Today's ⊕ left the evening's reminder standing and the phone asked
       * for work that had just been written down. Reported on device. Debounced
       * like the reader's, which is free here — the alarm being withdrawn is
       * hours away.
       */
      queueReminderSync();
      await hapticSaved();
      router.back();
    } catch (e) {
      await hapticRejected();
      setError(e instanceof Error ? e.message : tr('log.couldNotSave'));
      setSaving(false);
    }
  }

  // No category yet — opened from the reader, or the one passed was deleted —
  // or the user has tapped the name to change it. Asked before anything else;
  // every other question depends on the answer.
  if (categories && (!category || asking)) {
    return (
      <ScrollView
        style={[styles.sheet, { backgroundColor: t.bar }]}
        contentContainerStyle={styles.content}>
        <Text style={[styles.heading, { color: t.text }]}>{tr('log.whichCategory')}</Text>
        {categories.length ? (
          VISIONS.map((v) => {
            const forVision = categories.filter((c) => c.vision === v);
            if (!forVision.length) return null;
            return (
              <View key={v} style={styles.group}>
                <Label>{tr(VISION_LABEL[v])}</Label>
                <View style={styles.chips}>
                  {forVision.map((c) => (
                    <Chip
                      key={c.id}
                      label={c.name}
                      color={c.color}
                      selected={c.id === categoryId}
                      onPress={() => {
                        setChosen(c.id);
                        setAsking(false);
                        // The surah defaults follow whichever category is now
                        // answering, and a number typed for the old one is not
                        // an answer about this one.
                        setSurah(null);
                        setAyahText('');
                        hapticSelect();
                      }}
                    />
                  ))}
                </View>
              </View>
            );
          })
        ) : (
          <Body dim>{tr('picker.noCategories')}</Body>
        )}
        <Button
          label={tr('common.cancel')}
          variant="ghost"
          onPress={() => (asking ? setAsking(false) : router.back())}
        />
      </ScrollView>
    );
  }

  if (picking) {
    return (
      <View style={[styles.sheet, { backgroundColor: t.bar }]}>
        <View style={styles.pickerHeader}>
          <Text style={[styles.heading, { color: t.text }]}>{tr('log.whichSurah')}</Text>
          <Button label={tr('log.back')} variant="ghost" onPress={() => setPicking(false)} />
        </View>
        <FlatList
          data={SURAHS}
          keyExtractor={(s) => String(s.id)}
          initialNumToRender={20}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr('log.surahRowA11y', { name: item.name, count: ayahCount(item.id) })}
              onPress={() => {
                setSurah(item.id);
                // The old ayah belongs to the old surah; keeping it would let an
                // out-of-range number look valid for a moment.
                setAyahText('');
                setPicking(false);
                hapticSelect();
              }}
              style={({ pressed }) => [
                styles.row,
                { borderBottomColor: t.line },
                (pressed || item.id === surahId) && { backgroundColor: t.surfaceAlt },
              ]}>
              <Text style={[styles.rowNum, { color: t.textDim }]}>{item.id}</Text>
              <View style={styles.rowMain}>
                <Text style={[styles.rowName, { color: t.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.rowMeta, { color: t.textDim }]}>
                  {tr('log.surahMeta', { count: ayahCount(item.id), page: item.page })}
                </Text>
              </View>
              <Arabic size={font.lg}>{item.nameAr}</Arabic>
            </Pressable>
          )}
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.sheet, { backgroundColor: t.bar }]}
      contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={[styles.heading, { color: t.text }]}>
          {tr(by === 'span' ? 'log.whichPages' : 'log.whereStopped')}
        </Text>
        {category ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('log.changeCategoryA11y', { name: category.name })}
            hitSlop={8}
            onPress={() => {
              hapticSelect();
              setAsking(true);
            }}
            style={({ pressed }) => [styles.who, pressed && styles.pressed]}>
            <Text style={[styles.sub, { color: t.textDim }]}>
              <Text style={nameStyle(category.name, font.sm)}>{category.name}</Text> ·{' '}
              {tr(category.vision === 'seeing' ? 'vision.sight' : 'log.fromMemory')}
            </Text>
            <Ionicons name="swap-horizontal" size={14} color={t.textDim} />
          </Pressable>
        ) : null}
      </View>

      {/* Which way the answer is being given. Two chips rather than a switch:
          they are two questions, not two states of one. */}
      <View style={styles.chips}>
        <Chip
          label={tr('log.byAyah')}
          selected={by === 'ayah'}
          onPress={() => {
            setBy('ayah');
            hapticSelect();
          }}
        />
        <Chip
          label={tr('log.byPage')}
          selected={by === 'page'}
          onPress={() => {
            setBy('page');
            hapticSelect();
          }}
        />
        <Chip
          label={tr('log.bySpan')}
          selected={by === 'span'}
          onPress={() => {
            setBy('span');
            hapticSelect();
          }}
        />
      </View>

      {by === 'span' ? (
        <>
          <View style={styles.ends}>
            {(['from', 'to'] as const).map((e) => {
              const text = e === 'from' ? fromText : toText;
              const on = end === e;
              return (
                <Pressable
                  key={e}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    setEnd(e);
                    hapticSelect();
                  }}
                  style={[
                    styles.end,
                    { ...panel(t), borderColor: on ? t.leaf : t.line },
                  ]}>
                  <Text style={[styles.sub, { color: t.textDim }]}>
                    {tr(e === 'from' ? 'log.spanFrom' : 'log.spanTo')}
                  </Text>
                  <Text style={[styles.previewMain, { color: text ? t.text : t.textDim }]}>
                    {text || '—'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <NumberPad
            value={end === 'from' ? fromText : toText}
            onChange={end === 'from' ? setFromText : setToText}
            placeholder={tr('log.enterPage')}
          />
          {(fromText && !isValidPage(spanFrom)) || (toText && !isValidPage(spanTo)) ? (
            <Text style={[styles.sub, { color: t.ember }]}>
              {tr('log.pageOutOfRange', { total: TOTAL_PAGES })}
            </Text>
          ) : null}
          {spanValid ? (
            <View style={[styles.preview, panel(t)]}>
              <Text style={[styles.previewMain, { color: t.text }]}>
                {tr('common.pages', { count: spanSize })}
              </Text>
              <Text style={[styles.sub, { color: t.textDim }]}>
                {pageLabel(Math.min(spanFrom, spanTo))} → {pageLabel(Math.max(spanFrom, spanTo))}
              </Text>
            </View>
          ) : null}
          <Text style={[styles.sub, { color: t.textDim }]}>{tr('log.spanHint')}</Text>
        </>
      ) : by === 'page' ? (
        <>
          <Label>{tr('log.pageLabel', { max: TOTAL_PAGES })}</Label>
          <NumberPad value={pageText} onChange={setPageText} placeholder={tr('log.enterPage')} />
          {pageText && !pageValid ? (
            <Text style={[styles.sub, { color: t.ember }]}>
              {tr('log.pageOutOfRange', { total: TOTAL_PAGES })}
            </Text>
          ) : null}
        </>
      ) : (
        <>
        <Label>{tr('log.surah')}</Label>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('log.chooseSurahA11y')}
          onPress={() => setPicking(true)}
          style={({ pressed }) => [
            styles.select,
            panel(t),
            pressed && { backgroundColor: t.surfaceAlt },
          ]}>
          <Text style={[styles.selectText, { color: entry ? t.text : t.textDim }]}>
            {entry ? `${entry.id}. ${entry.name}` : tr('log.chooseSurah')}
          </Text>
          {entry ? <Arabic size={font.lg}>{entry.nameAr}</Arabic> : null}
        </Pressable>

        {surahId !== null ? (
          <>
            <Label>{tr('log.ayahLabel', { max: ayahCount(surahId) })}</Label>
            <NumberPad value={ayahText} onChange={setAyahText} placeholder={tr('log.enterAyah')} />
            {ayahText && !ayahValid ? (
              <Text style={[styles.sub, { color: t.ember }]}>
                {tr('log.ayahOutOfRange', { surah: entry?.name ?? '', count: ayahCount(surahId) })}
              </Text>
            ) : null}
          </>
        ) : null}

        </>
      )}

      {/* What is about to be saved, said back in the other unit from the one it
          was typed in — the page for an ayah, the surahs for a page. That
          crossing is the check: it is how a slip of the thumb becomes visible
          before it is stored. */}
      {valid && page ? (
        <View style={[styles.preview, panel(t)]}>
          <Text style={[styles.previewMain, { color: t.text }]}>
            {by === 'page' ? tr('common.page', { page }) : `${entry?.name} ${ayah}`}
          </Text>
          <Text style={[styles.sub, { color: t.textDim }]}>
            {by === 'page'
              ? onPage.map((sr) => `${sr.name} ${sr.from}–${sr.to}`).join(' · ') ||
                pageLabel(page)
              : tr('log.pagePreview', { page, label: pageLabel(page) })}
          </Text>
          {by === 'page' ? (
            <Text style={[styles.sub, { color: t.textDim }]}>{pageLabel(page)}</Text>
          ) : null}
        </View>
      ) : null}

      {canSweep && by !== 'span' ? (
        <View style={[styles.preview, panel(t)]}>
          <SwitchRow
            label={tr('log.sweepLabel', { from: gap[0], to: gap[gap.length - 1] })}
            hint={tr('log.sweepHint', { count: gap.length })}
            value={sweep}
            onValueChange={setSweep}
          />
        </View>
      ) : null}

      <View style={styles.group}>
        <Label>{tr('log.when')}</Label>
        <View style={styles.chips}>
          {WHEN.map(([value, key]) => (
            <Chip
              key={value}
              label={tr(key)}
              selected={when === value}
              onPress={() => {
                setWhen(value);
                hapticSelect();
              }}
            />
          ))}
        </View>
        {when === 'yesterday' ? (
          <Text style={[styles.sub, { color: t.textDim }]}>{tr('log.whenYesterdayHint')}</Text>
        ) : when === 'earlier' ? (
          <Text style={[styles.sub, { color: t.textDim }]}>{tr('log.whenEarlierHint')}</Text>
        ) : null}
      </View>

      {error ? <Text style={[styles.sub, { color: t.ember }]}>{error}</Text> : null}

      <View style={styles.actions}>
        <Button
          label={tr(saving ? 'log.saving' : 'common.save')}
          icon="checkmark"
          onPress={save}
          disabled={!valid || saving}
        />
        <Button label={tr('common.cancel')} variant="ghost" onPress={() => router.back()} />
      </View>
    </ScrollView>
  );
}

const WHEN: ['today' | 'yesterday' | 'earlier', Key][] = [
  ['today', 'log.whenToday'],
  ['yesterday', 'log.whenYesterday'],
  ['earlier', 'log.whenEarlier'],
];

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  content: { padding: space.lg, paddingBottom: space.xxl, gap: space.md },
  header: { gap: space.xs, marginBottom: space.xs },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  pressed: { opacity: 0.6 },
  heading: { fontSize: font.xl, fontWeight: '700' },
  sub: { fontSize: font.sm },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: 52,
  },
  selectText: { fontSize: font.md, fontWeight: '600', flexShrink: 1 },
  preview: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    gap: 2,
  },
  previewMain: { fontSize: font.lg, fontWeight: '700' },
  actions: { gap: space.md, marginTop: space.lg },
  group: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  ends: { flexDirection: 'row', gap: space.sm },
  end: { flex: 1, borderWidth: 2, borderRadius: radius.md, padding: space.md, gap: 2 },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    padding: space.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowNum: { fontSize: font.xs, width: 26, fontWeight: '700' },
  rowMain: { flex: 1, gap: 2 },
  rowName: { fontSize: font.md },
  rowMeta: { fontSize: font.xs },
});
