import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { getAllSettings, getSetting, putSetting, useSettings } from '@/db/settings';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import { latestTopic, parseTopicsDone, subjectDoneKey, SUBJECT_LAST_KEY, topicReadKey } from '@/lib/libraryRead';
import { serializeMeta, serializeRuns } from '@/lib/readThrough';
import { pageOfAyah, surahEntry } from '@/lib/mushafNav';
import { headingTitle, subjects, topicRows, type TopicRow } from '@/lib/subjects';
import { parseTranslation, TRANSLATION_KEY, translationsOnly } from '@/lib/translation';
import { ayahText } from '@/quran/text';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, ground, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { ArabicBlock, AyahMark, TafsirLink, TranslationLines } from '@/ui/dua';
import { Button } from '@/ui/kit';
import { ReadCard, ReadProgress, useReadThrough } from '@/ui/readThrough';
import { ArticleText, Heading, TopicHadith, useSubjectLangs } from '@/ui/subjects';
import { TranslationChips } from '@/ui/TranslationChips';

/**
 * One topic's ayahs, in the order the index prints them: the bundled Uthmani
 * text, the chosen translations, and a way into the mushaf at that page.
 * "Open in mushaf" passes from=subjects, so back comes here (the 2026-10-21
 * back fix in read.tsx).
 *
 * A science article (2026-10-27) is the same list with its text between the
 * ayahs, each ayah where the article cites it, and its source at the foot.
 */
export default function SubjectTopicScreen() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const settings = useSettings();
  const glossLangs = useSubjectLangs();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { sections, byId } = subjects();
  const topic = byId.get(Number(id));
  const rows = useMemo(() => (topic ? topicRows(topic) : []), [topic]);
  const ayahCount = rows.filter((r) => r.kind === 'ayah').length;
  const langs = translationsOnly(parseTranslation(settings.get(TRANSLATION_KEY), lang), lang);
  // Ayahs only, numbered as they come: an article's text between them is not ticked.
  const numbers = useMemo(() => {
    let n = 0;
    return rows.map((r) => (r.kind === 'ayah' ? ++n : 0));
  }, [rows]);
  const topicId = Number(id);
  const { done, meta, upcoming, toggle, reset, all } = useReadThrough(topicReadKey(topicId), ayahCount, async (count) => {
    if (!topic) return;
    const key = subjectDoneKey(sections[topic.section].key);
    const read = parseTopicsDone(await getSetting(key));
    if (count >= ayahCount) read.add(topicId);
    if (count === 0) read.delete(topicId);
    await putSetting(key, serializeRuns(new Set([...read].map((n) => n + 1))));
    if (count > 0) {
      await putSetting(
        SUBJECT_LAST_KEY,
        serializeMeta({ at: new Date().toISOString(), done: count, total: ayahCount, stoppedAt: String(topicId) }),
      );
    } else if (latestTopic(await settingsReader())?.topic === topicId) await putSetting(SUBJECT_LAST_KEY, '');
  });
  const list = useRef<FlatList<TopicRow>>(null);
  const goTo = (n: number | null) => {
    const index = n === null ? -1 : numbers.indexOf(n);
    if (index >= 0) list.current?.scrollToIndex({ index, animated: true, viewOffset: space.lg });
  };
  // Left half-way, it opens at the ayah it stopped on.
  const opened = useRef(false);
  useEffect(() => {
    if (!done || opened.current) return;
    opened.current = true;
    let next = 1;
    while (done.has(next)) next++;
    if (done.size) setTimeout(() => goTo(next), 450);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  if (!topic) return null;
  const where = [sections[topic.section], topic.parent]
    .flatMap((x) => (x ? [headingTitle(x, glossLangs)] : []))
    .join(' · ');

  return (
    <View style={[styles.fill, ground(t)]}>
      <Stack.Screen options={{ title: headingTitle(topic, glossLangs) }} />
      <FlatList
        ref={list}
        extraData={done}
        // A card far down has not been measured yet: go near it, then to it.
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
          setTimeout(() => list.current?.scrollToIndex({ index, animated: false, viewOffset: space.lg }), 120);
        }}
        data={rows}
        keyExtractor={(r: TopicRow, i) => (r.kind === 'ayah' ? `${r.ref.surah}:${r.ref.ayah}:${i}` : r.key)}
        contentContainerStyle={styles.list}
        initialNumToRender={6}
        windowSize={7}
        ListHeaderComponent={
          <View style={styles.head}>
            <Text style={[styles.where, { color: t.gold }, dir]}>{where}</Text>
            <Heading n={topic} langs={glossLangs} size={22} bold />
            {topic.article && !ayahCount ? null : (
              <Text style={[styles.count, { color: t.textDim }, dir]}>
                {topic.article
                  ? tr('subjects.articleCount', { count: ayahCount })
                  : topic.page
                    ? tr('subjects.ayahs', { count: ayahCount, page: topic.page })
                    : tr('subjects.ayahsOnly', { count: ayahCount })}
              </Text>
            )}
            <TranslationChips />
            {ayahCount ? (
              <ReadProgress
                done={done?.size ?? 0}
                total={ayahCount}
                meta={meta}
                item={meta?.stoppedAt ? refLabel(rows, numbers.indexOf(Number(meta.stoppedAt))) : ''}
              />
            ) : null}
          </View>
        }
        // Where an article is from is said once, in Settings → Sources (2026-10-28).
        ListFooterComponent={
          <>
            {topic.article ? null : <TopicHadith topic={topic} />}
            {ayahCount ? (
              <View style={styles.foot}>
                {(done?.size ?? 0) < ayahCount ? (
                  <Button
                    label={tr('lib.allRead')}
                    icon="checkmark-done-outline"
                    onPress={() => {
                      void hapticSaved();
                      all();
                    }}
                  />
                ) : null}
                <Button
                  label={tr('dua.startAgain')}
                  icon="refresh-outline"
                  variant="ghost"
                  onPress={() => {
                    hapticSelect();
                    reset();
                    list.current?.scrollToOffset({ offset: 0, animated: true });
                  }}
                />
              </View>
            ) : null}
          </>
        }
        renderItem={({ item, index }) => {
          if (item.kind === 'text') return <ArticleText n={item.n} langs={glossLangs} heading={item.heading} />;
          const ref = item.ref;
          const text = ayahText(ref);
          const surah = surahEntry(ref.surah);
          const page = pageOfAyah(ref.surah, ref.ayah);
          return (
            <ReadCard
              done={done?.has(numbers[index]) ?? false}
              next={upcoming === numbers[index]}
              label={`${lang === 'en' ? (surah?.name ?? '') : (surah?.nameAr ?? '')} ${ref.surah}:${ref.ayah}`}
              onPress={() => {
                const next = toggle(numbers[index]);
                if (next === null) hapticSelect();
                else {
                  void hapticSaved();
                  goTo(next);
                }
              }}
              foot={
                <View style={styles.links}>
                  {page ? (
                    <Pressable
                      accessibilityRole="button"
                      hitSlop={6}
                      onPress={() => router.push(`/read?page=${page}&from=subjects`)}
                      style={styles.open}>
                      <Ionicons name="book-outline" size={16} color={t.leaf} />
                      <Text style={[styles.openText, { color: t.leaf }]}>{tr('fav.open')}</Text>
                    </Pressable>
                  ) : null}
                  <TafsirLink ayah={ref} />
                </View>
              }>
              <Text style={[styles.surah, { color: t.text }, dir]} numberOfLines={1}>
                {lang === 'en' ? (surah?.name ?? '') : (surah?.nameAr ?? '')}
                <Text style={[styles.ref, { color: t.gold }]}>{`  ${ref.surah}:${ref.ayah}`}</Text>
              </Text>
              {text ? (
                <ArabicBlock size={text.ar.length < 160 ? 22 : 20}>
                  {text.ar}
                  <AyahMark n={ref.ayah} />
                </ArabicBlock>
              ) : null}
              <TranslationLines ayah={ref} langs={langs} />
            </ReadCard>
          );
        }}
      />
    </View>
  );
}

/** The settings as a lookup, read once. */
async function settingsReader(): Promise<(key: string) => string | undefined> {
  const all = await getAllSettings();
  return (k) => all.get(k);
}

/** "2:255", for the line saying where reading stopped. */
function refLabel(rows: readonly TopicRow[], index: number): string {
  const row = rows[index];
  return row?.kind === 'ayah' ? `${row.ref.surah}:${row.ref.ayah}` : '';
}

const styles = StyleSheet.create({
  foot: { gap: space.sm, marginTop: space.md },
  fill: { flex: 1 },
  list: { padding: space.lg, gap: space.sm, paddingBottom: space.xxl * 2 },
  head: { gap: space.xs, marginBottom: space.sm },
  where: { fontSize: font.sm, fontWeight: '700' },
  count: { fontSize: font.sm, marginBottom: space.xs },
  surah: { fontSize: font.md, fontWeight: '700' },
  ref: { fontFamily: fonts.mono, fontSize: font.xs },
  links: { flexDirection: 'row', alignItems: 'center', gap: space.lg, flexWrap: 'wrap' },
  open: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  openText: { fontSize: font.sm, fontWeight: '700' },
});
