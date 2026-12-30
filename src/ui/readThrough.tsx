import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { getSetting, putSetting } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import { formatLastRead } from '@/lib/lastRead';
import { lastKey, openState, parseDoneSet, parseMeta, serializeMeta, serializeRuns, type ReadMeta } from '@/lib/readThrough';
import { serializeLatest } from '@/lib/serializeLatest';
import { useT, useTextDir, useWording } from '@/state/langPrefs';
import { font, fonts, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Button, Card, Sheet, TallyRule } from '@/ui/kit';

/**
 * A list read one by one, kept as the 99 Names keep theirs: tap one when it is
 * read, stop half-way and it carries on there, finish it and it starts fresh
 * next time. Items are numbered from 1.
 */
export function useReadThrough(key: string, total: number, onSave?: (done: number) => Promise<void>) {
  const [done, setDone] = useState<Set<number> | null>(null);
  const [meta, setMeta] = useState<ReadMeta | null>(null);
  const latest = useRef<Set<number>>(new Set());
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });

  useEffect(() => {
    let live = true;
    void Promise.all([getSetting(key), getSetting(lastKey(key))]).then(([d, m]) => {
      if (!live) return;
      let set = parseDoneSet(d, total);
      if (openState(set.size, total) === 'fresh') set = new Set();
      latest.current = set;
      setMeta(parseMeta(m));
      setDone(set);
    });
    return () => {
      live = false;
    };
  }, [key, total]);

  const write = useMemo(
    () =>
      serializeLatest(async () => {
        const set = latest.current;
        let next = 1;
        while (set.has(next)) next++;
        await putSetting(key, serializeRuns(set));
        // Started again is not read: the "last read" line goes with the ticks.
        await putSetting(
          lastKey(key),
          set.size
            ? serializeMeta({ at: new Date().toISOString(), done: set.size, total, stoppedAt: next <= total ? String(next) : '' })
            : '',
        );
        await save.current?.(set.size);
      }),
    [key, total],
  );

  const commit = useCallback(
    (next: Set<number>) => {
      latest.current = next;
      setDone(next);
      if (!next.size) setMeta(null);
      void write();
    },
    [write],
  );

  /** Ticks or unticks one; answers the next one still unread after ticking. */
  const toggle = useCallback(
    (n: number): number | null => {
      const next = new Set(latest.current);
      if (next.has(n)) {
        next.delete(n);
        commit(next);
        return null;
      }
      next.add(n);
      commit(next);
      for (let i = 1; i <= total; i++) if (!next.has(i)) return i;
      return null;
    },
    [commit, total],
  );
  /** The first one not read yet. */
  const upcoming = useMemo(() => {
    if (!done) return undefined;
    for (let i = 1; i <= total; i++) if (!done.has(i)) return i;
    return undefined;
  }, [done, total]);
  const reset = useCallback(() => commit(new Set()), [commit]);
  const all = useCallback(() => commit(new Set(Array.from({ length: total }, (_, i) => i + 1))), [commit, total]);

  return { done, meta, upcoming, toggle, reset, all };
}

/** How far through, when it was last read, and where it stopped. */
export function ReadProgress({ done, total, meta, item }: { done: number; total: number; meta: ReadMeta | null; item: string }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const wording = useWording();
  const when = meta ? formatLastRead(meta.at, wording) : null;
  return (
    <Card>
      {meta && when ? (
        <Text style={[styles.small, { color: t.textDim }, dir]}>
          {meta.done >= meta.total ? tr('asma.partFinished', { when }) : tr('read.lastStopped', { when, item: item || '—' })}
        </Text>
      ) : null}
      <View style={styles.tally}>
        <View style={styles.flex}>
          <TallyRule progress={total ? done / total : 0} color={t.leaf} />
        </View>
        <Text style={[styles.mono, { color: t.textDim }]}>{`${done}/${total}`}</Text>
      </View>
      <Text style={[styles.small, { color: t.textDim }, dir]}>{tr('asma.readHintPart')}</Text>
    </Card>
  );
}

/**
 * An item read by tapping it, as the ruqyah and the 99 Names are (his ask,
 * 2026-12-30; before it, a small circle under the text had to be hit). What
 * opens something else goes in `foot`, outside the tap, as on a ruqyah routine.
 */
export function ReadCard({
  done,
  next,
  label,
  onPress,
  children,
  foot,
}: {
  done: boolean;
  /** The one to read now: edged in gold. */
  next: boolean;
  /** What a screen reader calls it. */
  label: string;
  onPress: () => void;
  children: ReactNode;
  foot?: ReactNode;
}) {
  const t = useTheme();
  const tr = useT();
  return (
    <View
      style={[
        styles.card,
        panel(t),
        {
          boxShadow: t.shadow,
          borderColor: done ? t.leaf : next ? t.gold : t.line,
          borderWidth: next ? 2 : StyleSheet.hairlineWidth,
        },
      ]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={label}
        accessibilityHint={tr('lib.markRead')}
        onPress={onPress}
        style={({ pressed }) => [styles.tap, foot ? styles.tapOverFoot : null, pressed && styles.pressed]}>
        {children}
        {done ? <Text style={[styles.check, { color: t.leaf }]}>{`✓ ${tr('lib.read')}`}</Text> : null}
      </Pressable>
      {foot ? <View style={styles.cardFoot}>{foot}</View> : null}
    </View>
  );
}

/** "Last read · Sleeping — yesterday", and a way straight back to it. */
export function LastReadRow({ name, line, onPress }: { name: string; line: string; onPress: () => void }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        hapticSelect();
        onPress();
      }}
      style={({ pressed }) => [styles.last, panel(t), { borderColor: `${t.gold}80` }, pressed && styles.pressed]}>
      <Ionicons name="bookmark-outline" size={18} color={t.gold} />
      <View style={styles.flex}>
        <Text style={[styles.lastName, { color: t.gold }, dir]}>{`${tr('asma.lastRead')} · ${name}`}</Text>
        <Text style={[styles.small, { color: t.textDim }, dir]}>{line}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.textDim} />
    </Pressable>
  );
}

/**
 * Start again for a whole page of sections. Asked first, unlike one section's
 * own: this clears weeks of ticks at a tap.
 */
export function StartAgainAll({ body, onReset }: { body: string; onReset: () => void }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button label={tr('dua.startAgain')} icon="refresh-outline" variant="ghost" onPress={() => setAsking(true)} />
      <Sheet visible={asking} onClose={() => setAsking(false)}>
        <Text style={[styles.ask, { color: t.text }, dir]}>{body}</Text>
        <Button
          label={tr('dua.startAgain')}
          icon="refresh-outline"
          onPress={() => {
            setAsking(false);
            onReset();
          }}
        />
        <Button label={tr('common.cancel')} variant="ghost" onPress={() => setAsking(false)} />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  small: { fontSize: font.sm },
  tally: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mono: { fontFamily: fonts.mono, fontSize: font.sm },
  card: { borderRadius: radius.xl, overflow: 'hidden' },
  tap: { padding: space.lg, gap: space.sm },
  tapOverFoot: { paddingBottom: space.sm },
  cardFoot: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  check: { fontSize: font.xs, fontWeight: '800' },
  last: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, borderRadius: radius.md, padding: space.md },
  lastName: { fontSize: font.sm, fontWeight: '700' },
  ask: { fontSize: font.md, lineHeight: Math.round(font.md * 1.5) },
  pressed: { opacity: 0.6 },
});
