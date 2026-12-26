import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { queueReminderSync } from '@/db/reminders';
import { getSetting, putSetting, useSettings } from '@/db/settings';
import { DAILY_SECTIONS, meaningOf } from '@/lib/dailyDuas';
import { SESSION_KEYS, SESSIONS, type Item, type SessionKey } from '@/lib/duaContent';
import {
  countOf,
  countsKey,
  isItemDone,
  itemsDone,
  nextUnfinished,
  parseCounts,
  parseTargets,
  serializeCounts,
  serializeTargets,
  tap,
  targetOf,
  TARGETS_KEY,
  untap,
  type Counts,
  type Targets,
} from '@/lib/duaRoutine';
import { hapticRejected, hapticSaved, hapticSelect } from '@/lib/haptics';
import { formatLastRead } from '@/lib/lastRead';
import { lastKey, openState, parseMeta, serializeMeta, type ReadMeta } from '@/lib/readThrough';
import { serializeLatest } from '@/lib/serializeLatest';
import {
  DUA_TRANSLATION_KEY,
  parseTranslation,
  TRANSLATION_KEY,
  translationsOnly,
  type TrShow,
} from '@/lib/translation';
import { ayahText, type AyahRef } from '@/quran/text';
import { today as todayNow, useDevClock } from '@/state/devClock';
import { useFeature } from '@/state/featurePrefs';
import { useLang, useT, useTextDir, useWording } from '@/state/langPrefs';
import { font, fonts, ground, lineFor, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { AyahPopup } from '@/ui/AyahPopup';
import { ArabicBlock, AyahMark, pick, QuranText, RichText, SourceLine, TafsirLink, TranslationLines } from '@/ui/dua';
import { Body, Button, Card, Chip, Label, Sheet, TallyRule } from '@/ui/kit';
import { TranslationChips } from '@/ui/TranslationChips';

/**
 * One routine, counted: every card is the counter for its own item.
 *
 * **Counts are held here and written behind the taps.** Tahlil is a hundred
 * taps made quickly; round-tripping each one through a live query would drop
 * some and make the number stutter. So the screen reads the row once, counts
 * in its own state, and writes the latest state through a writer that
 * coalesces — at most one write in flight, and the last one always lands.
 * Everything else (the tab, the Today card) reads the settings map live and
 * sees the result a moment later.
 */
export default function RoutineScreen() {
  const { routine } = useLocalSearchParams<{ routine: string }>();
  const key = (SESSION_KEYS as string[]).includes(routine ?? '') ? (routine as SessionKey) : 'morning';
  const session = SESSIONS[key];
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  const translationFeature = useFeature('translation');

  const [counts, setCounts] = useState<Counts | null>(null);
  const [targets, setTargets] = useState<Targets>({});
  /**
   * When it was last read and where it stopped — for the routine that is not
   * daily (someone ill), which is read through and then read again. See
   * `readThrough.ts` for his rule: finished starts fresh, half-way carries on.
   */
  const readThrough = !session.daily;
  // The day, and with it a daily routine's counts, turns at Fajr once a place is set.
  const fajrSet = useDevClock((s) => s.fajrPlace !== null);
  const metaKey = lastKey(countsKey(key));
  const [meta, setMeta] = useState<ReadMeta | null>(null);
  const wording = useWording();
  const [flash, setFlash] = useState<string | null>(null);
  /** An ayah tapped in a source line or note, shown over the routine. */
  const [popAyah, setPopAyah] = useState<AyahRef | null>(null);
  // The going-to-bed du'a, put in front of you once the bedtime ruqyah is finished (his ask, 2026-12-06).
  const [bedDua, setBedDua] = useState(false);
  const latest = useRef<{ counts: Counts; targets: Targets }>({ counts: {}, targets: {} });
  const scroll = useRef<ScrollView>(null);
  const cardY = useRef<Record<string, number>>({});

  // Read once. The live map would answer [] before it has run, and a routine
  // shown empty for a frame and then filling in looks like counts being lost.
  useEffect(() => {
    let live = true;
    void (async () => {
      const [c, tg, m] = await Promise.all([getSetting(countsKey(key)), getSetting(TARGETS_KEY), getSetting(metaKey)]);
      if (!live) return;
      let parsed = parseCounts(c, session.daily, todayNow());
      const tgs = parseTargets(tg);
      if (readThrough) {
        setMeta(parseMeta(m));
        // Finished last time: this is a new reading, so it starts empty.
        if (openState(itemsDone(parsed, tgs, key, session), session.items.length) === 'fresh') parsed = {};
      }
      // Stopped half-way: carry on from the first item not done. A daily
      // routine too, since 2026-10-24 — "I read half, when opened again it all
      // got reset": the counts were there, but it opened at the top.
      const upcoming = nextUnfinished(parsed, tgs, key, session);
      if (upcoming && itemsDone(parsed, tgs, key, session) > 0) {
        setTimeout(() => {
          const y = cardY.current[upcoming.id];
          if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - space.xl), animated: true });
        }, 450);
      }
      latest.current = { counts: parsed, targets: tgs };
      setCounts(parsed);
      setTargets(tgs);
    })();
    return () => {
      live = false;
    };
  }, [key, session.daily]);

  const write = useMemo(
    () =>
      serializeLatest(async () => {
        await putSetting(countsKey(key), serializeCounts(todayNow(), latest.current.counts));
        await putSetting(TARGETS_KEY, serializeTargets(latest.current.targets));
        if (readThrough) {
          const { counts: c, targets: tg } = latest.current;
          const next: ReadMeta = {
            at: new Date().toISOString(),
            done: itemsDone(c, tg, key, session),
            total: session.items.length,
            stoppedAt: nextUnfinished(c, tg, key, session)?.id ?? null,
          };
          await putSetting(metaKey, serializeMeta(next));
        }
      }),
    [key, readThrough, metaKey, session],
  );

  const show = useCallback((msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash((m) => (m === msg ? null : m)), 1600);
  }, []);

  const commit = (c: Counts, tg: Targets = targets) => {
    latest.current = { counts: c, targets: tg };
    setCounts(c);
    setTargets(tg);
    void write();
  };

  const onTap = (item: Item) => {
    if (!counts) return;
    const next = tap(counts, targets, key, item);
    if (!next) {
      hapticRejected();
      show(tr('dua.alreadyDone'));
      return;
    }
    commit(next);
    if (!isItemDone(next, targets, key, item)) {
      hapticSelect();
      return;
    }
    hapticSaved();
    const allDone = itemsDone(next, targets, key, session) === session.items.length;
    show(
      allDone
        ? tr('dua.complete', { name: pick(session.name, lang) })
        : tr('dua.itemDone', { name: pick(item.t, lang) }),
    );
    // A finished routine takes today's reminder out of the queue.
    if (allDone && session.daily) queueReminderSync(500);
    if (allDone && key === 'sleep') setTimeout(() => setBedDua(true), 600);
    // Move on to the next unfinished card, the way the reader turns a page.
    const upcoming = nextUnfinished(next, targets, key, session);
    const y = upcoming ? cardY.current[upcoming.id] : undefined;
    if (y !== undefined) setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, y - space.xl), animated: true }), 250);
  };

  const trOn = translationFeature && settings.get(DUA_TRANSLATION_KEY) === 'on';
  const picked = parseTranslation(settings.get(TRANSLATION_KEY), lang);
  const langs = translationsOnly(picked, lang);

  const total = session.items.length;
  const done = counts ? itemsDone(counts, targets, key, session) : 0;

  const how = session.how ? (
    <Card>
      <Label>{tr('dua.how')}</Label>
      {(session.how[lang] ?? session.how.en).map((step, i) => (
        <RichText key={i} size={font.sm} style={styles.step}>{`${i + 1}. ${step}`}</RichText>
      ))}
    </Card>
  ) : null;

  return (
    <View style={[styles.fill, ground(t)]}>
      <Stack.Screen options={{ title: pick(session.short ?? session.name, lang) }} />
      <ScrollView
        ref={scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl * 2 }]}>
        <Card>
          <View style={styles.headRow}>
            <View style={styles.flex}>
              <Text style={[styles.headName, { color: t.text }, dir]}>{pick(session.name, lang)}</Text>
              <Text style={[styles.dim, { color: t.textDim }, dir]}>
                {`${pick(session.when, lang)} · ${tr('dua.minutes', { n: session.mins })} · ${tr('dua.tapToCount')}`}
              </Text>
            </View>
            {lang === 'en' ? (
              <Text style={{ fontFamily: fonts.arabicBold, color: t.gold, fontSize: 28, lineHeight: 44 }}>
                {session.tag}
              </Text>
            ) : null}
          </View>
          <View style={styles.tally}>
            <View style={styles.flex}>
              <TallyRule progress={total ? done / total : 0} color={t.leaf} />
            </View>
            <Text style={[styles.mono, { color: t.textDim }]}>{`${done}/${total}`}</Text>
          </View>
          {readThrough && meta ? (
            <Text style={[styles.dim, { color: t.textDim }, dir]}>
              {meta.done >= meta.total
                ? tr('read.lastFinished', { when: formatLastRead(meta.at, wording) ?? '' })
                : tr('read.lastStopped', {
                    when: formatLastRead(meta.at, wording) ?? '',
                    item: pick(session.items.find((it) => it.id === meta.stoppedAt)?.t ?? session.items[0].t, lang),
                  })}
            </Text>
          ) : null}
          {session.summary ? (
            <RichText dim size={font.sm} onAyah={setPopAyah}>
              {pick(session.summary, lang)}
            </RichText>
          ) : null}

          {translationFeature ? (
            <>
              <View style={styles.headRow}>
                <Ionicons name="language-outline" size={20} color={t.leaf} />
                <Text style={[styles.flex, styles.switchLabel, { color: t.text }, dir]}>
                  {tr('quran.translation')}
                </Text>
                <Switch
                  accessibilityLabel={tr('quran.translation')}
                  value={trOn}
                  onValueChange={(v) => {
                    hapticSelect();
                    void putSetting(DUA_TRANSLATION_KEY, v ? 'on' : 'off');
                  }}
                  trackColor={{ false: t.line, true: t.leaf }}
                  thumbColor={t.dark ? t.text : t.surface}
                />
              </View>
              {trOn ? (
                <>
                  <TranslationChips needsOne />
                  <Body dim>{tr('quran.onlyQuran')}</Body>
                </>
              ) : null}
            </>
          ) : null}
        </Card>

        {key === 'sleep' ? how : null}

        {session.items.map((item) => {
          const tg = targetOf(targets, key, item);
          const c = counts ? countOf(counts, targets, key, item) : 0;
          const isDone = c >= tg;
          const label = item.tick ? tr(isDone ? 'dua.done' : 'dua.tapWhenDone') : `${isDone ? '✓ ' : ''}${c} / ${tg}`;
          return (
            <View
              key={item.id}
              onLayout={(e) => {
                cardY.current[item.id] = e.nativeEvent.layout.y;
              }}
              style={[styles.item, { ...panel(t), borderColor: isDone ? t.leaf : t.line }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('dua.countA11y', { name: pick(item.t, lang), count: c, target: tg })}
                disabled={!counts}
                onPress={() => onTap(item)}
                style={({ pressed }) => [styles.tap, pressed && { backgroundColor: t.surfaceAlt }]}>
                <View style={styles.headRow}>
                  <Text style={[styles.flex, styles.itemTitle, { color: t.text }, dir]}>{pick(item.t, lang)}</Text>
                  <View
                    style={[
                      styles.countPill,
                      isDone
                        ? { backgroundColor: t.leaf, borderColor: t.leaf }
                        : { borderColor: t.line },
                    ]}>
                    <Text style={[styles.countText, { color: isDone ? t.onLeaf : t.textDim }]}>{label}</Text>
                  </View>
                </View>
                <ItemText item={item} translate={trOn} langs={langs} />
                {item.note ? (
                  <RichText dim size={font.sm} onAyah={setPopAyah}>
                    {pick(item.note, lang)}
                  </RichText>
                ) : null}
                {item.n === 100 ? <Text style={[styles.big, { color: t.leaf }]}>{c}</Text> : null}
              </Pressable>
              <View style={styles.foot}>
                <SourceLine
                  src={item.src}
                  note={item.srcNote ? pick(item.srcNote, lang) : undefined}
                  onAyah={setPopAyah}
                  style={[styles.src, { color: t.textDim }, dir]}
                />
                {item.q && translationFeature ? <TafsirLink ayah={{ surah: item.q[0], ayah: item.q[1] }} /> : null}
              </View>
              {item.choices || c > 0 ? (
                <View style={styles.foot}>
                  {item.choices?.map((n) => (
                    <Chip
                      key={n}
                      label={`×${n}`}
                      selected={tg === n}
                      color={t.gold}
                      onPress={() => {
                        // Not before the saved counts are in, or this would write an empty routine over them.
                        if (!counts) return;
                        hapticSelect();
                        commit(counts, { ...targets, [`${key}.${item.id}`]: n });
                      }}
                    />
                  ))}
                  <View style={styles.flex} />
                  {c > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr('dua.takeBack')}
                      hitSlop={6}
                      onPress={() => {
                        hapticSelect();
                        commit(untap(counts ?? {}, targets, key, item));
                      }}
                      style={({ pressed }) => [styles.minus, { borderColor: t.line }, pressed && styles.pressed]}>
                      <Ionicons name="remove" size={16} color={t.textDim} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              <View style={[styles.bar, { backgroundColor: t.surfaceAlt }]}>
                <View style={{ width: `${Math.round((c / tg) * 100)}%`, height: '100%', backgroundColor: t.leaf }} />
              </View>
            </View>
          );
        })}

        {key !== 'sleep' ? how : null}

        <Button
          label={tr('dua.startAgain')}
          icon="refresh-outline"
          variant="ghost"
          onPress={() => {
            hapticSelect();
            commit({});
            show(tr('dua.cleared'));
            scroll.current?.scrollTo({ y: 0, animated: true });
          }}
        />
        <Text style={[styles.foot2, { color: t.textDim }]}>
          {`${tr(session.daily ? (fajrSet ? 'dua.clearFajr' : 'dua.clearMidnight') : 'dua.clearManual')} ${tr('dua.estimates')}`}
        </Text>
      </ScrollView>

      {flash ? (
        <View pointerEvents="none" style={[styles.toast, { backgroundColor: t.text, bottom: insets.bottom + space.xl }]}>
          <Text style={[styles.toastText, { color: t.bg }]}>{flash}</Text>
        </View>
      ) : null}
      <AyahPopup ayah={popAyah} onChange={setPopAyah} onClose={() => setPopAyah(null)} />
      {bedDua ? <BedDuaSheet onClose={() => setBedDua(false)} /> : null}
    </View>
  );
}

/**
 * An item's Arabic. A du'a is one block. The Qur'an comes from the bundled
 * text — run together with its markers, or, with translation on, broken at the
 * ayahs so each carries its own translation beneath it.
 */
function ItemText({ item, translate, langs }: { item: Item; translate: boolean; langs: readonly TrShow[] }) {
  const t = useTheme();
  if (!item.q) {
    return item.ar ? <ArabicBlock size={item.ar.length < 90 ? 24 : 20}>{item.ar}</ArabicBlock> : null;
  }
  const [s, from, to] = item.q;
  if (!translate) return <QuranText q={item.q} size={to - from > 2 || s === 2 ? 20 : 24} />;
  const rows = [];
  for (let a = from; a <= to; a++) {
    const text = ayahText({ surah: s, ayah: a });
    if (!text) continue;
    rows.push(
      <View key={a} style={[styles.ayah, a > from && { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
        <ArabicBlock size={text.ar.length < 90 ? 24 : 20}>
          {text.ar}
          <AyahMark n={a} />
        </ArabicBlock>
        <TranslationLines ayah={{ surah: s, ayah: a }} langs={langs} />
      </View>,
    );
  }
  return <>{rows}</>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  headName: { fontSize: font.lg, fontWeight: '700', letterSpacing: -0.5 },
  dim: { fontSize: font.sm },
  tally: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mono: { fontFamily: fonts.mono, fontSize: font.sm },
  switchLabel: { fontSize: font.md, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  step: { fontSize: font.sm },
  item: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: 'hidden' },
  tap: { padding: space.lg, gap: space.sm },
  itemTitle: { fontSize: font.md, fontWeight: '600' },
  countPill: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  countText: { fontFamily: fonts.mono, fontSize: font.sm, fontWeight: '700' },
  big: { fontSize: font.xxl, fontWeight: '700', letterSpacing: -1, lineHeight: font.xxl + 4 },
  ayah: { gap: space.xs, paddingTop: space.sm },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  src: { flex: 1, fontSize: font.xs },
  minus: { width: 30, height: 30, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 3 },
  pressed: { opacity: 0.6 },
  foot2: { fontSize: font.xs, textAlign: 'center' },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  toastText: { fontSize: font.sm, fontWeight: '600' },
});

/** The daily du'as' "Going to bed" (Bukhari 6312), the same text the Library shows. */
const BED_DUA = DAILY_SECTIONS.flatMap((s) => s.items).find((d) => d.id === 'sleep');

function BedDuaSheet({ onClose }: { onClose: () => void }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  if (!BED_DUA) return null;
  const meaning = meaningOf(BED_DUA, lang);
  return (
    <Sheet visible onClose={onClose}>
      <Label>{pick(BED_DUA.t, lang)}</Label>
      <ArabicBlock>{BED_DUA.ar}</ArabicBlock>
      {meaning ? <Text style={[{ color: t.text, fontSize: font.md }, dir]}>{meaning.text}</Text> : null}
      <SourceLine src={BED_DUA.src} onAyah={() => undefined} style={[{ color: t.textDim, fontSize: font.sm }, dir]} />
      <Button label={tr('common.done')} icon="checkmark-outline" variant="primary" onPress={onClose} />
    </Sheet>
  );
}
