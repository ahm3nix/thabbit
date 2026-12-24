import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { hapticSelect } from '@/lib/haptics';
import { juzOfPage } from '@/lib/mushaf';
import { useT, useTextDir } from '@/state/langPrefs';
import { font, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Button, Sheet } from '@/ui/kit';

/**
 * What a tap on a box in Tracking offers: the one place to open a page, log it
 * by hand, take it off, or mark it Solid.
 *
 * Asked for on 2026-10-03 — "how can I manually log or remove the tracking",
 * and "I can also remove that mark as solid". Each of those was possible
 * before, but from three different screens (the log sheet, Settings → Clear,
 * the reader's rating chips), and none of them was where he was looking: at the
 * page on the board. So the board is where they are now.
 *
 * Removing asks twice, in place — the button turns into "Tap again to remove" —
 * rather than through a system dialog. It deletes this round's reading of the
 * page in this category and nothing else.
 */
export type PageSheetState = {
  page: number;
  inRange: boolean;
  /** The day this round first logged it, or null when it has not been. */
  loggedOn: string | null;
  solid: boolean;
  /** Lines read on it, when it is part-read and not logged; 0 otherwise. */
  lines?: number;
};

export function PageSheet({
  state,
  categoryName,
  color,
  onClose,
  onOpen,
  onLog,
  onRemove,
  onSolid,
  onLines,
}: {
  state: PageSheetState | null;
  categoryName: string;
  color: string;
  onClose: () => void;
  onOpen: (page: number) => void;
  onLog: (page: number) => void;
  onRemove: (page: number) => void;
  onSolid: (page: number, on: boolean) => void;
  /** Sets how many of the page's lines are read; see `setPageLines`. */
  onLines?: (page: number, lines: number) => void;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const [confirming, setConfirming] = useState(false);
  const page = state?.page ?? null;
  const logged0 = state ? state.loggedOn !== null : false;
  const had = logged0 ? 15 : (state?.lines ?? 0);
  const [lines, setLines] = useState(had);
  // A new page starts unarmed: the second tap has to be on the same page.
  useEffect(() => {
    setConfirming(false);
    setLines(had);
  }, [page, had]);

  if (!state) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const logged = state.loggedOn !== null;
  const status = logged
    ? tr('pageSheet.loggedOn', { date: state.loggedOn! })
    : !state.inRange
      ? tr('pageSheet.outside')
      : state.lines
        ? tr('pageSheet.lines', { done: state.lines, total: 15 })
        : tr('pageSheet.notRead');

  return (
    <Sheet visible onClose={onClose}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={[styles.title, { color: t.text }]}>{tr('common.page', { page: state.page })}</Text>
          <Text style={[styles.sub, { color: t.textDim }, dir]} numberOfLines={1}>
            {`${tr('pageSheet.juz', { juz: juzOfPage(state.page) })} · ${categoryName}`}
          </Text>
        </View>
        <View
          style={[
            styles.status,
            logged
              ? { backgroundColor: color, borderColor: color }
              : state.inRange
                ? { backgroundColor: `${color}40`, borderColor: 'transparent' }
                : { borderColor: t.line },
          ]}>
          <Text style={[styles.statusText, { color: logged ? t.onLeaf : t.text }]} numberOfLines={1}>
            {status}
          </Text>
        </View>
      </View>

      {/* With all thirty juz on the board, pages outside the range are a tap
          away too. They can be read and logged like any other — it is
          revision — but they do not move this category's progress. */}
      {!state.inRange ? <Text style={[styles.sub, { color: t.textDim }, dir]}>{tr('pageSheet.outsideHint')}</Text> : null}

      <Button label={tr('pageSheet.open')} icon="book-outline" onPress={() => onOpen(state.page)} />
      {!logged ? (
        <Button label={tr('pageSheet.log')} icon="add-circle-outline" variant="ghost" onPress={() => onLog(state.page)} />
      ) : null}
      {logged ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (!confirming) {
              hapticSelect();
              setConfirming(true);
              return;
            }
            onRemove(state.page);
          }}
          style={({ pressed }) => [
            styles.remove,
            { borderColor: t.ember, backgroundColor: confirming ? `${t.ember}22` : 'transparent' },
            pressed && styles.pressed,
          ]}>
          <Ionicons name="close-circle-outline" size={18} color={t.ember} />
          <Text style={[styles.removeText, { color: t.ember }]}>
            {confirming ? tr('pageSheet.removeConfirm') : tr('pageSheet.remove')}
          </Text>
        </Pressable>
      ) : null}

      {/* Lines read on this page, in either direction: fewer takes lines back
          (a reveal tapped once too often), more records them as read today,
          fifteen logs the page. Asked for on 2026-10-16: "clear by lines". */}
      {onLines ? (
        <View style={[styles.solidRow, { borderColor: lines !== had ? t.gold : t.line }]}>
          <View style={styles.flex}>
            <Text style={[styles.solidTitle, { color: t.text }, dir]}>{tr('pageSheet.linesRead')}</Text>
            <Text style={[styles.sub, { color: t.textDim }, dir]}>
              {lines === had
                ? tr('pageSheet.linesHint')
                : lines < had
                  ? tr('pageSheet.linesLess', { count: had - lines })
                  : lines === 15
                    ? tr('pageSheet.linesWhole')
                    : tr('pageSheet.linesMore', { count: lines - had })}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('pageSheet.linesFewer')}
            disabled={lines <= 0}
            hitSlop={6}
            onPress={() => {
              hapticSelect();
              setLines((n) => Math.max(0, n - 1));
            }}
            style={({ pressed }) => [styles.step, { borderColor: t.line }, (pressed || lines <= 0) && styles.pressed]}>
            <Ionicons name="remove" size={18} color={t.text} />
          </Pressable>
          <Text style={[styles.linesValue, { color: t.text }]}>{`${lines}/15`}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('pageSheet.linesMoreA11y')}
            disabled={lines >= 15}
            hitSlop={6}
            onPress={() => {
              hapticSelect();
              setLines((n) => Math.min(15, n + 1));
            }}
            style={({ pressed }) => [styles.step, { borderColor: t.line }, (pressed || lines >= 15) && styles.pressed]}>
            <Ionicons name="add" size={18} color={t.text} />
          </Pressable>
        </View>
      ) : null}
      {onLines && lines !== had ? (
        <Button label={tr('pageSheet.linesSave', { lines })} icon="checkmark-outline" onPress={() => onLines(state.page, lines)} />
      ) : null}

      <View style={[styles.solidRow, { borderColor: t.line }]}>
        <View style={[styles.solidDot, { backgroundColor: t.solid }]} />
        <View style={styles.flex}>
          <Text style={[styles.solidTitle, { color: t.text }, dir]}>{tr('pageSheet.solid')}</Text>
          <Text style={[styles.sub, { color: t.textDim }, dir]}>{tr('pageSheet.solidHint')}</Text>
        </View>
        <Switch
          accessibilityLabel={tr('pageSheet.solid')}
          value={state.solid}
          onValueChange={(v) => {
            hapticSelect();
            onSolid(state.page, v);
          }}
          trackColor={{ false: t.line, true: t.solid }}
          thumbColor={t.dark ? t.text : t.surface}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { fontSize: font.lg, fontWeight: '700' },
  sub: { fontSize: font.xs },
  status: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    maxWidth: '50%',
  },
  statusText: { fontSize: font.xs, fontWeight: '700' },
  remove: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space.md,
  },
  removeText: { fontSize: font.md, fontWeight: '700' },
  solidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
  },
  solidDot: { width: 12, height: 12, borderRadius: 6 },
  step: {
    width: 34,
    height: 34,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linesValue: { fontSize: font.md, fontWeight: '800', minWidth: 44, textAlign: 'center', fontVariant: ['tabular-nums'] },
  solidTitle: { fontSize: font.md, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
