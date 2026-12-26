import { Stack } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getSetting, putSetting } from '@/db/settings';
import { asmaLastLine, asmaMetaKey, asmaReadKey, type ReadPart } from '@/lib/asmaParts';
import { ISM, NAMES } from '@/lib/duaContent';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import { formatLastRead } from '@/lib/lastRead';
import {
  openState,
  parseDoneSet,
  parseMeta,
  serializeDoneSet,
  serializeMeta,
  type ReadMeta,
} from '@/lib/readThrough';
import { serializeLatest } from '@/lib/serializeLatest';
import { useLang, useT, useTextDir, useWording } from '@/state/langPrefs';
import { font, fonts, ground, panel, radius, space, urduText, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import {
  ASSESS,
  DuaBody,
  DUAS,
  itemLabel,
  LOH,
  LohBody,
  MORE,
  partCount,
  partLabel,
  ReportedBody,
  ShowCtx,
  useAsmaShow,
  VerseBody,
  VERSES,
} from '@/ui/asma';
import { LATIN } from '@/ui/dua';
import { Button, Card, TallyRule } from '@/ui/kit';

/** The names reported in the evidence (the Asma page's Part Four) — edged in gold. */
const REPORTED = ISM.reported as number[];

/**
 * A part of the Asma page read through one at a time — "add read it in 99
 * names of Allah, just like ruqyah have" (2026-10-16).
 *
 * The same shape as a ruqyah routine: a card per item, tap it once it is said,
 * the next one comes up, and a bar fills. It follows the read-through rule the
 * ill du'a does (`readThrough.ts`): finished, it starts fresh next time;
 * stopped half-way, it carries on there; and it says when it was last read.
 * Counts are held here and written behind the taps, as on a routine screen.
 *
 * Every part has one since 2026-10-21, each with its own progress
 * (`asmaParts.ts`). Since 2026-10-22 it is what the Asma page shows by default
 * ("I want to read only one by one"), with the page's own chips as `header`;
 * `app/dua/asma-read.tsx` is the same reader as a screen of its own.
 */
export function AsmaReader({
  part,
  header,
  footer,
  titled = false,
}: {
  part: ReadPart;
  header?: ReactNode;
  /** After the cards: what the source says under a part's items. */
  footer?: ReactNode;
  titled?: boolean;
}) {
  const DONE_KEY = asmaReadKey(part);
  const META_KEY = asmaMetaKey(part);
  const TOTAL = partCount(part);
  const items = useMemo(() => Array.from({ length: TOTAL }, (_, i) => i + 1), [TOTAL]);
  const show = useAsmaShow();
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const wording = useWording();
  const insets = useSafeAreaInsets();
  // The same chips as the list (useAsmaShow): English, Urdu and the transliteration can each be on.
  const showEn = show.en;
  const showUr = show.ur;

  const [done, setDone] = useState<Set<number> | null>(null);
  const [meta, setMeta] = useState<ReadMeta | null>(null);
  const latest = useRef<Set<number>>(new Set());
  const scroll = useRef<ScrollView>(null);
  const cardY = useRef<Record<number, number>>({});

  useEffect(() => {
    let live = true;
    void (async () => {
      const [d, m] = await Promise.all([getSetting(DONE_KEY), getSetting(META_KEY)]);
      if (!live) return;
      let set = parseDoneSet(d, TOTAL);
      setMeta(parseMeta(m));
      if (openState(set.size, TOTAL) === 'fresh') set = new Set();
      latest.current = set;
      setDone(set);
      const next = items.find((n) => !set.has(n));
      if (next && set.size > 0) {
        setTimeout(() => {
          const y = cardY.current[next];
          if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - space.xl), animated: true });
        }, 450);
      }
    })();
    return () => {
      live = false;
    };
  }, [DONE_KEY, META_KEY, TOTAL, items]);

  const write = useMemo(
    () =>
      serializeLatest(async () => {
        const set = latest.current;
        await putSetting(DONE_KEY, serializeDoneSet(set));
        await putSetting(
          META_KEY,
          serializeMeta({
            at: new Date().toISOString(),
            done: set.size,
            total: TOTAL,
            stoppedAt: String(items.find((n) => !set.has(n)) ?? ''),
          }),
        );
      }),
    [DONE_KEY, META_KEY, TOTAL, items],
  );

  const commit = (next: Set<number>) => {
    latest.current = next;
    setDone(next);
    void write();
  };

  const onTap = (n: number) => {
    if (!done) return;
    const next = new Set(done);
    if (next.has(n)) {
      next.delete(n);
      hapticSelect();
      commit(next);
      return;
    }
    next.add(n);
    commit(next);
    void hapticSaved();
    const upcoming = items.find((x) => !next.has(x));
    const y = upcoming ? cardY.current[upcoming] : undefined;
    if (y !== undefined) setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, y - space.xl), animated: true }), 220);
  };

  const count = done?.size ?? 0;
  const current = done ? items.find((x) => !done.has(x)) : undefined;
  const when = meta ? formatLastRead(meta.at, wording) : null;
  const stopped = meta?.stoppedAt ? itemLabel(part, Number(meta.stoppedAt), lang) : '';
  const ninety = part === 'ninety';

  return (
    <View style={[styles.fill, ground(t)]}>
      {titled ? (
        <Stack.Screen options={{ title: ninety ? tr('asma.readTitle') : tr('asma.readPartTitle', { part: partLabel(part, lang) }) }} />
      ) : null}
      <ScrollView ref={scroll} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl * 2 }]}>
        {header}
        <Card>
          <Text style={[styles.arTitle, { color: t.gold }]}>{ninety ? 'الأسماء الحسنى' : partLabel(part, 'ar')}</Text>
          {meta && when ? (
            <Text style={[styles.dim, { color: t.textDim }, dir]}>
              {asmaLastLine(meta, when, stopped, tr)}
            </Text>
          ) : null}
          <View style={styles.tally}>
            <View style={styles.flex}>
              <TallyRule progress={count / TOTAL} color={t.leaf} />
            </View>
            <Text style={[styles.mono, { color: t.textDim }]}>{`${count}/${TOTAL}`}</Text>
          </View>
          <Text style={[styles.dim, { color: t.textDim }, dir]}>{tr(ninety ? 'asma.readHint' : 'asma.readHintPart')}</Text>
        </Card>

        <ShowCtx.Provider value={show}>
        {items.map((n) => {
          const isDone = done?.has(n) ?? false;
          const isNext = current === n;
          const name = ninety ? NAMES[n - 1] : undefined;
          return (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={itemLabel(part, n, lang)}
              accessibilityState={{ checked: isDone }}
              disabled={!done}
              onLayout={(e) => {
                cardY.current[n] = e.nativeEvent.layout.y;
              }}
              onPress={() => onTap(n)}
              style={({ pressed }) => [
                styles.card,
                panel(t),
                {
                  // Gold-edged where the name is reported in the evidence, as the
                  // list on the Asma page had it before it gave way to this.
                  borderColor: isDone ? t.leaf : isNext ? t.gold : ninety && REPORTED.includes(n) ? t.goldDeep : t.line,
                  borderWidth: isNext ? 2 : StyleSheet.hairlineWidth,
                },
                pressed && { opacity: 0.7 },
              ]}>
              {name ? (
                <>
                  <View style={styles.head}>
                    <Text style={[styles.mono, { color: t.textDim }]}>{name.n}</Text>
                    <Text style={[styles.ar, { color: t.gold }]}>{name.ar}</Text>
                  </View>
                  {show.tl ? <Text style={[styles.tl, { color: t.text }]}>{name.tl}</Text> : null}
                  {showEn ? <Text style={[styles.me, { color: t.textDim }]}>{name.en}</Text> : null}
                  {showUr ? <Text style={[styles.ur, { color: t.textDim }]}>{name.ur}</Text> : null}
                </>
              ) : (
                <View style={styles.body}>
                  <PartItem part={part} n={n} />
                </View>
              )}
              {isDone ? <Text style={[styles.check, { color: t.leaf }]}>{tr('asma.said')}</Text> : null}
            </Pressable>
          );
        })}
        </ShowCtx.Provider>

        {footer}
        <Button
          label={tr('dua.startAgain')}
          icon="refresh-outline"
          variant="ghost"
          onPress={() => {
            hapticSelect();
            commit(new Set());
            scroll.current?.scrollTo({ y: 0, animated: true });
          }}
        />
      </ScrollView>
    </View>
  );
}

/** Item `n` (1-based) of a part other than the 99, drawn as the Asma page draws it. */
function PartItem({ part, n }: { part: ReadPart; n: number }) {
  const lang = useLang();
  const i = n - 1;
  switch (part) {
    case 'duas':
      return <DuaBody d={DUAS[i]} lang={lang} level={0} />;
    case 'more':
      return <DuaBody d={MORE[i]} lang={lang} level={MORE[i].grade === 'sahih' ? 0 : 1} />;
    case 'verses':
      return <VerseBody v={VERSES[i]} lang={lang} />;
    case 'reported':
      return <ReportedBody entry={ASSESS[i]} i={i} lang={lang} />;
    case 'loh':
      return <LohBody entry={LOH[i]} lang={lang} large />;
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  body: { gap: space.sm },
  fill: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  arTitle: { fontFamily: fonts.arabicBold, fontSize: 32, lineHeight: 56, textAlign: 'center' },
  dim: { fontSize: font.sm },
  tally: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mono: { fontFamily: fonts.mono, fontSize: font.sm },
  card: { borderRadius: radius.lg, padding: space.lg, gap: 2 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ar: { fontFamily: fonts.arabicBold, fontSize: 28, lineHeight: 48 },
  tl: { fontFamily: LATIN, fontSize: font.md, fontWeight: '700', textAlign: 'left', writingDirection: 'ltr' },
  me: { fontFamily: LATIN, fontSize: font.sm, textAlign: 'left', writingDirection: 'ltr' },
  ur: { ...urduText(14), textAlign: 'right', writingDirection: 'rtl' },
  check: { fontSize: font.xs, fontWeight: '800' },
});
