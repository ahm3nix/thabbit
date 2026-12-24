import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatSpans } from '@/lib/bookmark';
import { hapticSelect } from '@/lib/haptics';
import { useT } from '@/state/langPrefs';
import { font, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { useTabInset } from '@/ui/tabInset';

/** What the board hands up while boxes are selected. */
export type Selection = {
  pages: readonly number[];
  /** Selected pages not yet logged — what "Mark read today" would add. */
  toLog: number;
  /** Selected pages logged this round — what "Remove" would take off. */
  toRemove: number;
  onLog: () => void;
  onRemove: () => void;
  onDone: () => void;
};

/**
 * The bar that floats over Tracking while several boxes are selected.
 *
 * Asked for on 2026-10-16: removing and marking had to be done a box at a time
 * from the page sheet — "clearing multiple should be added in main board".
 * Long-press a box to start, tap more (or a juz number for its row), then act
 * on all of them. Remove asks twice, in place, as the page sheet does.
 *
 * It floats rather than sitting in the card because the board is thirty rows
 * tall: wherever you are on it, the actions are in reach.
 */
export function SelectionBar({ selection }: { selection: Selection }) {
  const t = useTheme();
  const tr = useT();
  const inset = useTabInset();
  const [armed, setArmed] = useState(false);
  const key = selection.pages.join(',');
  // A changed selection starts unarmed: the second tap must be on the same pages.
  useEffect(() => setArmed(false), [key]);

  return (
    <View
      style={[
        styles.bar,
        { bottom: inset + space.sm, backgroundColor: t.surface, borderColor: t.gold, boxShadow: t.shadow },
      ]}>
      <View style={styles.head}>
        <Text style={[styles.count, { color: t.text }]} numberOfLines={2}>
          {selection.pages.length
            ? tr('select.count', { count: selection.pages.length, pages: formatSpans(selection.pages) })
            : tr('select.none')}
        </Text>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={selection.onDone}>
          <Text style={[styles.done, { color: t.gold }]}>{tr('common.done')}</Text>
        </Pressable>
      </View>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          disabled={!selection.toLog}
          onPress={() => {
            hapticSelect();
            selection.onLog();
          }}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: t.leaf, borderColor: t.leaf },
            (!selection.toLog || pressed) && styles.dim,
          ]}>
          <Ionicons name="add-circle-outline" size={18} color={t.onLeaf} />
          <Text style={[styles.actionText, { color: t.onLeaf }]}>{tr('select.log', { count: selection.toLog })}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={!selection.toRemove}
          onPress={() => {
            if (!armed) {
              hapticSelect();
              setArmed(true);
              return;
            }
            selection.onRemove();
          }}
          style={({ pressed }) => [
            styles.action,
            { borderColor: t.ember, backgroundColor: armed ? `${t.ember}22` : 'transparent' },
            (!selection.toRemove || pressed) && styles.dim,
          ]}>
          <Ionicons name="close-circle-outline" size={18} color={t.ember} />
          <Text style={[styles.actionText, { color: t.ember }]}>
            {armed ? tr('pageSheet.removeConfirm') : tr('select.remove', { count: selection.toRemove })}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: space.md,
    gap: space.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  count: { flex: 1, fontSize: font.sm, fontWeight: '700', fontVariant: ['tabular-nums'] },
  done: { fontSize: font.md, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: space.sm },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space.sm,
  },
  actionText: { fontSize: font.sm, fontWeight: '700' },
  dim: { opacity: 0.5 },
});
