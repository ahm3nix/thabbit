import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { findSubjects, headingTitle, subjects, type Topic } from '@/lib/subjects';
import { deleteSettingsWhere, useSettings } from '@/db/settings';
import { formatLastRead } from '@/lib/lastRead';
import { latestTopic, parseTopicsDone, subjectDoneKey } from '@/lib/libraryRead';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { useT, useTextDir, useWording } from '@/state/langPrefs';
import { font, ground, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Empty } from '@/ui/kit';
import { LastReadRow, StartAgainAll } from '@/ui/readThrough';
import { Heading, SubjectChips, useSubjectLangs } from '@/ui/subjects';

/**
 * Qur'anic Subjects: the sections of the printed index (or our own, in the
 * public app), science after them, and a filter
 * over every heading in Arabic, English and Urdu. A section opens written out
 * whole; a filtered topic opens straight to its ayahs.
 */
export default function SubjectsScreen() {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();
  const langs = useSubjectLangs();
  const [query, setQuery] = useState('');
  const { sections, topics, byId } = subjects();
  const settings = useSettings();
  const wording = useWording();
  const last = latestTopic((k) => settings.get(k));
  const lastTopic = last ? byId.get(last.topic) : undefined;
  const found = useMemo(() => (query.trim() ? findSubjects(topics, query) : null), [query, topics]);

  const header = (
    <>
      <View style={[styles.box, { borderColor: t.line, backgroundColor: t.surface }]}>
        <Ionicons name="search" size={18} color={t.textDim} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={tr('subjects.filter')}
          placeholderTextColor={t.textDim}
          style={[styles.input, { color: t.text }]}
          returnKeyType="search"
        />
        {query ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr('subjects.clear')} hitSlop={8} onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={18} color={t.textDim} />
          </Pressable>
        ) : null}
      </View>
      <SubjectChips />
      {!found && last && lastTopic ? (
        <View style={styles.last}>
          <LastReadRow
            name={headingTitle(lastTopic, langs)}
            line={`${formatLastRead(last.meta.at, wording) ?? ''} · ${last.meta.done}/${last.meta.total}`}
            onPress={() => router.push({ pathname: '/subjects/topic/[id]', params: { id: String(lastTopic.id) } })}
          />
        </View>
      ) : null}
      {found ? (
        <Text style={[styles.count, { color: t.textDim }, dir]}>{tr('subjects.found', { count: found.length })}</Text>
      ) : (
        <Text style={[styles.count, { color: t.textDim }, dir]}>{tr(IS_PUBLIC_EDITION ? 'subjects.introPublic' : 'subjects.intro')}</Text>
      )}
    </>
  );

  if (found) {
    return (
      <View style={[styles.fill, ground(t)]}>
        <FlatList
          data={found}
          keyExtractor={(x) => String(x.id)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListHeaderComponent={header}
          ListEmptyComponent={<Empty>{tr('subjects.none')}</Empty>}
          renderItem={({ item }) => (
            <TopicRow
              topic={item}
              under={(item.parent ? `${headingTitle(item.parent, langs)} · ` : '') + headingTitle(sections[item.section], langs)}
              onPress={() => router.push({ pathname: '/subjects/topic/[id]', params: { id: String(item.id) } })}
            />
          )}
        />
      </View>
    );
  }

  return (
    <View style={[styles.fill, ground(t)]}>
      <FlatList
        data={sections}
        keyExtractor={(s) => String(s.index)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        ListFooterComponent={
          <>
            <StartAgainAll body={tr('lib.resetSubjects')} onReset={() => void deleteSettingsWhere((k) => k.startsWith('subj_'))} />
            <Text style={[styles.source, { color: t.textDim }, dir]}>{tr(IS_PUBLIC_EDITION ? 'subjects.sourcePublic' : 'subjects.source')}</Text>
          </>
        }
        extraData={settings}
        renderItem={({ item: s }) => {
          const read = parseTopicsDone(settings.get(subjectDoneKey(s.key))).size;
          return (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/subjects/[section]', params: { section: String(s.index) } })}
            style={({ pressed }) => [styles.row, panel(t), pressed && styles.pressed]}>
            <View style={styles.rowText}>
              <Heading n={s} langs={langs} size={17} bold />
              <Text style={[styles.meta, { color: t.gold }, dir]}>
                {tr('subjects.counts', { topics: s.topicCount, ayahs: s.ayahCount })}
              </Text>
              {read ? (
                <Text style={[styles.meta, { color: t.leaf }, dir]}>{tr('lib.topicsRead', { done: read, total: s.topicCount })}</Text>
              ) : null}
            </View>
            <Ionicons name={dir.writingDirection === 'rtl' ? 'chevron-back' : 'chevron-forward'} size={18} color={t.textDim} />
          </Pressable>
          );
        }}
      />
    </View>
  );
}

/** A topic in a list: its heading in the languages switched on, and where it sits. */
export function TopicRow({ topic, under, onPress }: { topic: Topic; under?: string; onPress: () => void }) {
  const t = useTheme();
  const langs = useSubjectLangs();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, panel(t), pressed && styles.pressed]}>
      <View style={styles.rowText}>
        <Heading n={topic} langs={langs} size={16} />
        {under ? (
          <Text style={[styles.meta, { color: t.gold }]} numberOfLines={1}>
            {under}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { padding: space.lg, gap: space.sm, paddingBottom: space.xxl * 2 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, fontSize: font.md, paddingVertical: space.sm },
  count: { fontSize: font.sm, marginTop: space.md, marginBottom: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
  },
  pressed: { opacity: 0.7 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  meta: { fontSize: font.xs, fontWeight: '700' },
  last: { marginTop: space.md },
  source: { fontSize: font.xs, marginTop: space.lg },
});
