import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type Animated from 'react-native-reanimated';

import { dailySection, meaningOf, virtueOf, type DailyDua, type GuideStep } from '@/lib/dailyDuas';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import { dailyReadKey } from '@/lib/libraryRead';
import type { AyahRef } from '@/quran/text';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { AyahPopup } from '@/ui/AyahPopup';
import { ArabicBlock, pick, SourceLine } from '@/ui/dua';
import { Body, Button, Card, SectionHeader } from '@/ui/kit';
import { ReadCard, ReadProgress, useReadThrough } from '@/ui/readThrough';
import { Screen } from '@/ui/Screen';

/**
 * One section of the daily du'as: its "how to" first, where it has one (the toilet, food, the
 * janazah — his ask, 2026-11-29: "like for toilet how to go toilet and recite dua when"), then
 * each du'a cut from its hadith or ayah, the meaning, and the source's own words on why.
 */
export default function DailySectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sec = dailySection(id);
  const tr = useT();
  const lang = useLang();
  const [popAyah, setPopAyah] = useState<AyahRef | null>(null);
  const total = sec?.items.length ?? 0;
  const { done, meta, upcoming, toggle, reset } = useReadThrough(dailyReadKey(id), total);
  const scroll = useRef<Animated.ScrollView>(null);
  const cardY = useRef<Record<number, number>>({});
  const listY = useRef(0);
  const goTo = (n: number | null) => {
    const y = n === null ? undefined : cardY.current[n];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, listY.current + y - space.lg), animated: true });
  };
  // Left half-way, it opens at the du'a it stopped on, as the 99 Names do.
  const opened = useRef(false);
  useEffect(() => {
    if (!done || opened.current) return;
    opened.current = true;
    let next = 1;
    while (done.has(next)) next++;
    if (done.size) setTimeout(() => goTo(next), 450);
  }, [done]);
  if (!sec) return <Screen>{null}</Screen>;
  return (
    <Screen scrollRef={scroll}>
      <Stack.Screen options={{ title: pick(sec.t, lang) }} />
      <View style={styles.list} onLayout={(e) => (listY.current = e.nativeEvent.layout.y)}>
        <ReadProgress
          done={done?.size ?? 0}
          total={total}
          meta={meta}
          item={meta?.stoppedAt ? pick(sec.items[Number(meta.stoppedAt) - 1]?.t ?? sec.t, lang) : ''}
        />
        {sec.guide ? (
          <>
            <SectionHeader>{tr('daily.guide')}</SectionHeader>
            <Guide steps={sec.guide} onAyah={setPopAyah} />
            <SectionHeader>{tr('nav.dailyDuas')}</SectionHeader>
          </>
        ) : null}
        {sec.items.map((d, i) => (
          <View key={d.id} onLayout={(e) => (cardY.current[i + 1] = e.nativeEvent.layout.y)}>
            <DuaCard
              d={d}
              onAyah={setPopAyah}
              done={done?.has(i + 1) ?? false}
              next={upcoming === i + 1}
              onRead={() => {
                const next = toggle(i + 1);
                if (next === null) hapticSelect();
                else {
                  void hapticSaved();
                  goTo(next);
                }
              }}
            />
          </View>
        ))}
        <Button
          label={tr('dua.startAgain')}
          icon="refresh-outline"
          variant="ghost"
          onPress={() => {
            hapticSelect();
            reset();
            scroll.current?.scrollTo({ y: 0, animated: true });
          }}
        />
      </View>
      <AyahPopup ayah={popAyah} onChange={setPopAyah} onClose={() => setPopAyah(null)} />
    </Screen>
  );
}

function Guide({ steps, onAyah }: { steps: GuideStep[]; onAyah: (a: AyahRef) => void }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  return (
    <Card style={styles.card}>
      {steps.map((s, i) => (
        <View key={i} style={styles.step}>
          <View style={[styles.num, { borderColor: t.gold }]}>
            <Text style={[styles.numText, { color: t.gold }]}>{i + 1}</Text>
          </View>
          <View style={styles.stepBody}>
            {s.t ? <Text style={[styles.stepText, { color: t.text }, dir]}>{pick(s.t, lang)}</Text> : null}
            {s.src ? <SourceLine src={s.src} onAyah={onAyah} style={[styles.small, { color: t.textDim }, dir]} /> : null}
            {s.ways?.map((w, j) => (
              <View key={j} style={[styles.way, panel(t)]}>
                <Text style={[styles.wayLabel, { color: t.gold }, dir]}>{pick(w.w, lang)}</Text>
                <Text style={[styles.stepText, { color: t.text }, dir]}>{pick(w.t, lang)}</Text>
                {w.src ? <SourceLine src={w.src} onAyah={onAyah} style={[styles.small, { color: t.textDim }, dir]} /> : null}
              </View>
            ))}
          </View>
        </View>
      ))}
      <Body dim>{tr('daily.guideNote')}</Body>
    </Card>
  );
}

function DuaCard({
  d,
  onAyah,
  done,
  next,
  onRead,
}: {
  d: DailyDua;
  onAyah: (a: AyahRef) => void;
  done: boolean;
  next: boolean;
  onRead: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const meaning = meaningOf(d, lang);
  const why = virtueOf(d, lang);
  return (
    <ReadCard
      done={done}
      next={next}
      label={pick(d.t, lang)}
      onPress={onRead}
      foot={<SourceLine src={d.src} onAyah={onAyah} style={[styles.small, { color: t.textDim }, dir]} />}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: t.text }, dir]}>{pick(d.t, lang)}</Text>
        <View style={[styles.pill, { borderColor: t.line }]}>
          <Text style={[styles.pillText, { color: t.textDim }]}>{`×${d.n}`}</Text>
        </View>
      </View>
      <ArabicBlock>{d.ar}</ArabicBlock>
      {meaning ? <Text style={[styles.meaning, { color: t.text }, dir]}>{meaning.text}</Text> : null}
      {meaning?.own ? <Text style={[styles.small, { color: t.textDim }, dir]}>{tr('daily.ownMeaning')}</Text> : null}
      {why ? (
        <Text style={[styles.small, { color: t.textDim }, dir]}>
          <Text style={{ color: t.gold, fontWeight: '700' }}>{tr('daily.why')}: </Text>
          {why}
        </Text>
      ) : null}
    </ReadCard>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md, paddingTop: space.sm },
  card: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1, fontSize: font.md, fontWeight: '600' },
  pill: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  pillText: { fontSize: font.sm },
  meaning: { fontSize: font.md, lineHeight: Math.round(font.md * 1.5) },
  small: { fontSize: font.sm },
  step: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  num: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  numText: { fontSize: font.xs, fontWeight: '700' },
  stepBody: { flex: 1, minWidth: 0, gap: space.xs },
  stepText: { fontSize: font.md, lineHeight: Math.round(font.md * 1.45) },
  way: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.sm, gap: 2, marginTop: space.xs },
  wayLabel: { fontSize: font.xs, fontWeight: '700', letterSpacing: 0.6 },
});
