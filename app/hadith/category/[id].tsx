import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import {
  getHadithCategory,
  getHadithSpans,
  removeHadithCategory,
  saveHadithCategory,
  startHadithAgain,
} from '@/db/hadithTrack';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import {
  BOOK_NAME,
  BOOKS,
  bookTotal,
  chaptersOf,
  chapterTitle,
  isDbBook,
  type BookId,
  type DbBookId,
} from '@/lib/hadith';
import { spanForChapters, wholeBook } from '@/lib/hadithTrack';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Button, Card, Chip, Field, IconButton, SectionHeader, Sheet, Stepper } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/**
 * A span as the editor holds it: a book, and either the whole of it or a run
 * of its chapters. an-Nawawi has no chapters, so it is always whole — or a
 * run of its 42, which the chapter fields stand in for.
 */
type Draft = { book: BookId; whole: boolean; fromCh: number; toCh: number };

/** Turns a saved span back into the chapters it started and ended on, if it lines up with them. */
function toDraft(s: { book: string; fromOrd: number; toOrd: number }): Draft | null {
  if (s.book === 'nawawi') {
    return { book: 'nawawi', whole: s.fromOrd === 1 && s.toOrd === 42, fromCh: s.fromOrd, toCh: s.toOrd };
  }
  if (!isDbBook(s.book)) return null;
  const list = chaptersOf(s.book);
  const whole = s.fromOrd === 1 && s.toOrd === bookTotal(s.book);
  const a = list.find((c) => c.start === s.fromOrd) ?? list.find((c) => s.fromOrd >= c.start && s.fromOrd < c.start + c.total);
  const b =
    list.find((c) => c.start + c.total - 1 === s.toOrd) ?? list.find((c) => s.toOrd >= c.start && s.toOrd < c.start + c.total);
  return { book: s.book, whole, fromCh: a?.ch ?? list[0].ch, toCh: b?.ch ?? list[list.length - 1].ch };
}

function toSpan(d: Draft) {
  if (d.whole) return wholeBook(d.book);
  if (d.book === 'nawawi') return { book: 'nawawi', fromOrd: Math.min(d.fromCh, d.toCh), toOrd: Math.max(d.fromCh, d.toCh) };
  return spanForChapters(d.book, d.fromCh, d.toCh);
}

export default function HadithCategoryEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const catId = isNew ? null : Number(id);
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const router = useRouter();

  const [loaded, setLoaded] = useState(isNew);
  /** A second tap on Save would add the category twice. */
  const saving = useRef(false);
  const [name, setName] = useState('');
  const [goal, setGoal] = useState(0);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [picking, setPicking] = useState<{ i: number; end: 'from' | 'to' } | null>(null);

  // Read once, by hand: `useLiveQuery` starts at [] and an editor seeded from
  // that would open blank and then refuse to take the real values.
  useEffect(() => {
    if (catId == null) return;
    let live = true;
    void Promise.all([getHadithCategory(catId), getHadithSpans(catId)]).then(([c, spans]) => {
      if (!live) return;
      if (c) {
        setName(c.name);
        setGoal(c.dailyGoal);
        setDrafts(spans.map(toDraft).filter((d): d is Draft => d !== null));
      }
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [catId]);

  const spans = drafts.map(toSpan).filter((s) => s !== null);
  const size = spans.reduce((n, s) => n + s.toOrd - s.fromOrd + 1, 0);
  const trimmed = name.trim();
  const canSave = loaded && trimmed.length > 0 && spans.length > 0;

  const update = (i: number, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  // A book already in the list is not offered again — Bukhari could be added
  // twice (2026-10-24). Its chapters are narrowed with Some chapters instead.
  const unadded = BOOKS.filter((b) => !drafts.some((d) => d.book === b));
  const addBook = (book: BookId) => {
    if (drafts.some((d) => d.book === book)) return;
    void hapticSelect();
    const list = isDbBook(book) ? chaptersOf(book) : null;
    setDrafts((ds) =>
      ds.some((d) => d.book === book)
        ? ds
        : [...ds, { book, whole: true, fromCh: list ? list[0].ch : 1, toCh: list ? list[list.length - 1].ch : 42 }],
    );
    if (!trimmed) setName(tr(BOOK_NAME[book].key));
  };

  async function save() {
    if (!canSave || saving.current) return;
    saving.current = true;
    try {
      await saveHadithCategory(catId, { name: trimmed, dailyGoal: goal, spans });
    } catch (e) {
      saving.current = false;
      throw e;
    }
    void hapticSaved();
    router.back();
  }

  function confirmStartAgain() {
    if (catId == null) return;
    Alert.alert(tr('htrack.startAgainTitle', { name: trimmed }), tr('htrack.startAgainBody'), [
      { text: tr('common.cancel'), style: 'cancel' },
      { text: tr('htrack.startAgain'), style: 'destructive', onPress: () => void startHadithAgain(catId) },
    ]);
  }

  function confirmDelete() {
    if (catId == null) return;
    Alert.alert(tr('htrack.deleteTitle', { name: trimmed }), tr('htrack.deleteBody'), [
      { text: tr('common.cancel'), style: 'cancel' },
      {
        text: tr('common.delete'),
        style: 'destructive',
        onPress: () => void removeHadithCategory(catId).then(() => router.back()),
      },
    ]);
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: tr(isNew ? 'htrack.newTitle' : 'htrack.editTitle') }} />
      <View style={styles.form}>
        <Field label={tr('htrack.name')} value={name} onChangeText={setName} maxLength={60} />

        <SectionHeader>{tr('htrack.covers')}</SectionHeader>
        {drafts.map((d, i) => (
          <SpanRow
            key={i}
            d={d}
            onWhole={(whole) => update(i, { whole })}
            onPick={(end) => setPicking({ i, end })}
            onRemove={() => setDrafts((ds) => ds.filter((_, j) => j !== i))}
          />
        ))}
        <Text style={[styles.hint, { color: t.textDim }, dir]}>
          {drafts.length ? tr('htrack.size', { count: size }) : tr('htrack.needSpan')}
        </Text>
        {unadded.length ? (
          <View style={styles.chips}>
            {unadded.map((b) => (
              <Chip key={b} label={`+ ${tr(BOOK_NAME[b].key)}`} selected={false} onPress={() => addBook(b)} />
            ))}
          </View>
        ) : null}

        <SectionHeader>{tr('htrack.target')}</SectionHeader>
        <Stepper label={tr('htrack.targetLabel')} hint={tr('htrack.targetHint')} value={goal} onChange={setGoal} min={0} max={500} />

        <Button label={tr('common.save')} icon="checkmark" onPress={() => void save()} disabled={!canSave} />
        {!isNew ? (
          <View style={styles.danger}>
            <Button label={tr('htrack.startAgain')} icon="refresh-outline" variant="ghost" onPress={confirmStartAgain} />
            <Button label={tr('htrack.delete')} icon="trash-outline" variant="danger" onPress={confirmDelete} />
          </View>
        ) : null}
      </View>

      <ChapterSheet
        draft={picking ? drafts[picking.i] : null}
        onClose={() => setPicking(null)}
        onPick={(ch) => {
          if (!picking) return;
          update(picking.i, picking.end === 'from' ? { fromCh: ch } : { toCh: ch });
          setPicking(null);
        }}
      />
    </Screen>
  );
}

function SpanRow({
  d,
  onWhole,
  onPick,
  onRemove,
}: {
  d: Draft;
  onWhole: (whole: boolean) => void;
  onPick: (end: 'from' | 'to') => void;
  onRemove: () => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const span = toSpan(d);
  const label = (ch: number) => {
    if (!isDbBook(d.book)) return tr('hadith.number', { n: ch });
    const c = chaptersOf(d.book).find((x) => x.ch === ch);
    return c ? `${c.ch}. ${chapterTitle(c, lang)}` : String(ch);
  };
  return (
    <Card>
      <View style={styles.spanTop}>
        <Text style={[styles.spanBook, { color: t.text }, dir]}>{tr(BOOK_NAME[d.book].key)}</Text>
        <IconButton icon="close" label={tr('htrack.removeSpan')} onPress={onRemove} />
      </View>
      <View style={styles.chips}>
        <Chip label={tr('htrack.whole')} selected={d.whole} onPress={() => onWhole(true)} />
        <Chip
          label={tr(d.book === 'nawawi' ? 'htrack.someHadith' : 'htrack.someChapters')}
          selected={!d.whole}
          onPress={() => onWhole(false)}
        />
      </View>
      {!d.whole ? (
        <View style={styles.ends}>
          <EndButton caption={tr('htrack.from')} value={label(d.fromCh)} onPress={() => onPick('from')} />
          <EndButton caption={tr('htrack.to')} value={label(d.toCh)} onPress={() => onPick('to')} />
        </View>
      ) : null}
      {span ? (
        <Text style={[styles.hint, { color: t.textDim }, dir]}>{tr('htrack.size', { count: span.toOrd - span.fromOrd + 1 })}</Text>
      ) : null}
    </Card>
  );
}

function EndButton({ caption, value, onPress }: { caption: string; value: string; onPress: () => void }) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${caption} ${value}`}
      onPress={onPress}
      style={({ pressed }) => [styles.end, { borderColor: t.line, backgroundColor: t.surfaceAlt }, pressed && styles.pressed]}>
      <Text style={[styles.endCaption, { color: t.textDim }, dir]}>{caption}</Text>
      <Text style={[styles.endValue, { color: t.text }, dir]} numberOfLines={2}>
        {value}
      </Text>
    </Pressable>
  );
}

/** The book's chapters to tap — or an-Nawawi's 42 — for one end of a span. */
function ChapterSheet({ draft, onClose, onPick }: { draft: Draft | null; onClose: () => void; onPick: (ch: number) => void }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const { height } = useWindowDimensions();
  const rows: { ch: number; label: string }[] = !draft
    ? []
    : isDbBook(draft.book)
      ? chaptersOf(draft.book as DbBookId).map((c) => ({ ch: c.ch, label: `${c.ch}. ${chapterTitle(c, lang)}` }))
      : Array.from({ length: 42 }, (_, i) => ({ ch: i + 1, label: tr('hadith.number', { n: i + 1 }) }));
  return (
    <Sheet visible={draft !== null} onClose={onClose}>
      <ScrollView style={{ maxHeight: height * 0.6 }}>
        {rows.map((r) => (
          <Pressable
            key={r.ch}
            accessibilityRole="button"
            onPress={() => onPick(r.ch)}
            style={({ pressed }) => [styles.pickRow, { borderColor: t.line }, pressed && styles.pressed]}>
            <Text style={[styles.pickText, { color: t.text }, dir]}>{r.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.md, paddingTop: space.md, paddingBottom: space.xl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  hint: { fontSize: font.sm },
  spanTop: { flexDirection: 'row', alignItems: 'center', marginBottom: space.sm },
  spanBook: { flex: 1, fontSize: font.md, fontWeight: '700' },
  ends: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  end: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.sm, gap: 2 },
  endCaption: { fontSize: font.xs },
  endValue: { fontSize: font.sm, fontWeight: '600' },
  danger: { gap: space.sm, marginTop: space.lg },
  pickRow: { paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  pickText: { fontSize: font.md },
  pressed: { opacity: 0.6 },
});
