import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { deleteSettingsWhere, useSettings } from '@/db/settings';
import { parseTopicsDone, subjectDoneKey, topicReadKey } from '@/lib/libraryRead';
import { lastKey, parseMeta } from '@/lib/readThrough';
import { surahEntry } from '@/lib/mushafNav';
import { formatRefs, headingTitle, subjects, type Group, type Topic } from '@/lib/subjects';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, ground, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { TallyRule } from '@/ui/kit';
import { StartAgainAll } from '@/ui/readThrough';
import { Heading, SubjectChips, useSubjectLangs } from '@/ui/subjects';

type Row =
  | { kind: 'group'; group: Group; key: string }
  | { kind: 'topic'; topic: Topic; key: string }
  /** A heading over sub-topics, drawn as one card holding them all. */
  | { kind: 'parent'; topic: Topic; key: string };

/**
 * One section of the index written out whole, as he asked ("the whole index
 * written out in the app"): every heading with its references as text. A
 * topic with references opens its ayahs; a cross-reference or a heading over
 * sub-topics is shown but does not open.
 *
 * **A heading over sub-topics is one card with its sub-topics inside**
 * (2026-10-24). They used to follow it as indented cards of their own, and the
 * indent was the only sign of where the group ended: under "Ibrahim" (Sarah,
 * the people of Ibrahim) the next topic, "The two daughters of Shu'ayb", read
 * as a third — *"it is confusing, like this is with topic Ibrahim"*. Now the
 * box closes before the next topic, with a gold rule down its edge and the
 * count of what it holds.
 */
export default function SubjectSectionScreen() {
  const t = useTheme();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const tr = useT();
  const langs = useSubjectLangs();
  const { section: param } = useLocalSearchParams<{ section: string }>();
  const section = subjects().sections[Number(param)];
  const name = (id: number) => (lang === 'en' ? (surahEntry(id)?.name ?? String(id)) : (surahEntry(id)?.nameAr ?? String(id)));

  // A section runs to 320 topics, so it is a list of rows rather than one long page.
  const rows = useMemo(() => {
    const out: Row[] = [];
    section?.groups.forEach((g, gi) => {
      if (g.ar) out.push({ kind: 'group', group: g, key: `g${gi}` });
      for (const topic of g.topics) {
        out.push({ kind: topic.subs.length ? 'parent' : 'topic', topic, key: `t${topic.id}` });
      }
    });
    return out;
  }, [section]);

  const settings = useSettings();
  const read = section ? parseTopicsDone(settings.get(subjectDoneKey(section.index))) : new Set<number>();
  /** A tick on a topic read to its end; how far, on one stopped half-way. */
  const mark = (topic: Topic) => {
    if (read.has(topic.id)) return <Ionicons name="checkmark-circle" size={18} color={t.leaf} />;
    const meta = parseMeta(settings.get(lastKey(topicReadKey(topic.id))));
    return meta ? <Text style={[styles.count, { color: t.leaf }]}>{`${meta.done}/${meta.total}`}</Text> : null;
  };

  if (!section) return null;
  const title = headingTitle(section, langs);
  const open = (topic: Topic) => router.push({ pathname: '/subjects/topic/[id]', params: { id: String(topic.id) } });
  const refsLine = (topic: Topic) =>
    topic.refs.length ? <Text style={[styles.refs, { color: t.gold }, dir]}>{formatRefs(topic.refs, lang, name)}</Text> : null;

  return (
    <View style={[styles.fill, ground(t)]}>
      <Stack.Screen options={{ title }} />
      <FlatList
        data={rows}
        extraData={settings}
        keyExtractor={(r) => r.key}
        contentContainerStyle={styles.list}
        initialNumToRender={20}
        ListHeaderComponent={
          <>
            <View style={styles.banner}>
              <Heading n={section} langs={langs} size={26} color={t.gold} bold center />
            </View>
            <SubjectChips />
            <View style={styles.progress}>
              <View style={styles.flex}>
                <TallyRule progress={section.topicCount ? read.size / section.topicCount : 0} color={t.leaf} />
              </View>
              <Text style={[styles.refs, { color: t.textDim }]}>
                {tr('lib.topicsRead', { done: read.size, total: section.topicCount })}
              </Text>
            </View>
          </>
        }
        ListFooterComponent={
          <StartAgainAll
            body={tr('lib.resetSection')}
            onReset={() => {
              const keys = new Set<string>([subjectDoneKey(section.index)]);
              for (const x of subjects().topics) {
                if (x.section !== section.index) continue;
                keys.add(topicReadKey(x.id));
                keys.add(lastKey(topicReadKey(x.id)));
              }
              void deleteSettingsWhere((k) => keys.has(k));
            }}
          />
        }
        renderItem={({ item }) => {
          if (item.kind === 'group') {
            return (
              <View style={[styles.group, item.group.level === 1 && { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
                <Heading n={item.group} langs={langs} size={item.group.level === 1 ? 20 : 18} bold />
              </View>
            );
          }
          const { topic } = item;
          if (item.kind === 'parent') {
            const head = (
              <View style={styles.parentHead}>
                <View style={styles.flex}>
                  <Heading n={topic} langs={langs} size={17} color={t.gold} bold />
                  {refsLine(topic)}
                </View>
                <Text style={[styles.count, { color: t.textDim }]}>{tr('subjects.subCount', { count: topic.subs.length })}</Text>
              </View>
            );
            return (
              <View style={[styles.parent, { ...panel(t), borderColor: t.line, borderLeftColor: t.gold }]}>
                {/* One heading in the whole index has references of its own; only that one opens. */}
                {topic.refs.length ? (
                  <Pressable accessibilityRole="button" onPress={() => open(topic)} style={({ pressed }) => pressed && styles.pressed}>
                    {head}
                  </Pressable>
                ) : (
                  head
                )}
                {topic.subs.map((s) => {
                  const body = (
                    <View style={styles.marked}>
                      <View style={styles.flex}>
                        <Heading n={s} langs={langs} size={15} />
                        {refsLine(s)}
                      </View>
                      {mark(s)}
                    </View>
                  );
                  return s.refs.length ? (
                    <Pressable
                      key={s.id}
                      accessibilityRole="button"
                      onPress={() => open(s)}
                      style={({ pressed }) => [styles.subRow, { borderTopColor: t.line }, pressed && styles.pressed]}>
                      {body}
                    </Pressable>
                  ) : (
                    <View key={s.id} style={[styles.subRow, { borderTopColor: t.line }]}>
                      {body}
                    </View>
                  );
                })}
              </View>
            );
          }
          // An article that cites no ayah still has its text to read.
          const opens = topic.refs.length > 0 || !!topic.article;
          const body = (
            <View style={styles.marked}>
              <View style={styles.flex}>
                <Heading n={topic} langs={langs} size={16} />
                {refsLine(topic)}
              </View>
              {mark(topic)}
            </View>
          );
          return opens ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => open(topic)}
              style={({ pressed }) => [
                styles.topic,
                panel(t),
                pressed && styles.pressed,
              ]}>
              {body}
            </Pressable>
          ) : (
            <View style={[styles.topic, styles.plain]}>{body}</View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { padding: space.lg, gap: space.sm, paddingBottom: space.xxl * 2 },
  banner: { marginBottom: space.sm },
  group: { paddingTop: space.md, gap: 2 },
  topic: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.md, gap: 2 },
  plain: { borderWidth: 0, paddingVertical: space.xs },
  // Its own gap above and below, on top of the list's, so the box reads as closed.
  parent: {
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 3,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginVertical: space.xs + 2,
  },
  parentHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, padding: space.md, paddingBottom: space.sm + 2 },
  count: { fontSize: font.xs, fontWeight: '700', letterSpacing: 0.4, paddingTop: space.xs },
  subRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: space.sm + 2, paddingHorizontal: space.md, gap: 2 },
  flex: { flex: 1, gap: 2 },
  marked: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  progress: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md },
  pressed: { opacity: 0.7 },
  refs: { fontSize: font.sm, lineHeight: font.sm * 1.6 },
});
