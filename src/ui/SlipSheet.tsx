import { Ionicons } from '@expo/vector-icons';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { clearPageSlips, removeSlip, slipsOnPageQuery } from '@/db/marks';
import { type Vision } from '@/db/schema';
import { type DayStr } from '@/lib/dates';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import { useT, useTextDir } from '@/state/langPrefs';
import { font, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Button, Sheet } from '@/ui/kit';

/**
 * What a tap on a Mistakes row offers: every slip on that page, each one
 * removable, and a way to take them all back.
 *
 * Asked for on 2026-10-09 — "if I hifz it right, how can I undo it". Until
 * then a slip could only be taken back from the reader's pill in the six
 * seconds after it was marked. Clearing all asks twice, in place, the way the
 * page sheet's Remove does.
 */
export function SlipSheet({
  page,
  vision,
  onClose,
  onOpen,
  formatDate,
}: {
  page: number | null;
  vision: Vision;
  onClose: () => void;
  onOpen: (page: number) => void;
  formatDate: (day: DayStr) => string;
}) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setConfirming(false), [page]);
  const { data: rows } = useLiveQuery(
    useMemo(() => slipsOnPageQuery(page ?? 0, vision), [page, vision]),
    [page, vision],
  );

  if (page === null) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const list = rows ?? [];

  return (
    <Sheet visible onClose={onClose}>
      <Text style={[styles.title, { color: t.text }, dir]}>{tr('slipSheet.title', { page })}</Text>

      <ScrollView style={styles.list} contentContainerStyle={styles.listInner}>
        {list.map((s) => {
          const when = formatDate(s.date as DayStr);
          const [ws, wa, wn] = (s.word ?? '').split(':');
          const where =
            s.word && s.line !== null
              ? tr('slipSheet.word', { line: s.line, ayah: `${ws}:${wa}`, word: wn })
              : s.line !== null
                ? tr('slipSheet.line', { line: s.line })
                : tr('slipSheet.noLine');
          return (
            <View key={s.id} style={[styles.row, { borderColor: t.line, backgroundColor: t.surfaceAlt }]}>
              <View style={[styles.dot, { backgroundColor: t.ember }]} />
              <Text style={[styles.where, { color: t.text }, dir]} numberOfLines={1}>
                {where}
              </Text>
              <Text style={[styles.when, { color: t.textDim }]} numberOfLines={1}>
                {when}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('slipSheet.remove', { when: `${where}, ${when}` })}
                hitSlop={10}
                onPress={() => {
                  hapticSelect();
                  void removeSlip(s.id);
                  // The last one empties the row, and the row leaves the list.
                  if (list.length === 1) onClose();
                }}
                style={({ pressed }) => [styles.x, pressed && styles.pressed]}>
                <Ionicons name="close-circle-outline" size={22} color={t.ember} />
              </Pressable>
            </View>
          );
        })}
      </ScrollView>

      <Button label={tr('pageSheet.open')} icon="book-outline" onPress={() => onOpen(page)} />
      {list.length ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (!confirming) {
              hapticSelect();
              setConfirming(true);
              return;
            }
            void hapticSaved();
            void clearPageSlips(page, vision);
            onClose();
          }}
          style={({ pressed }) => [
            styles.clear,
            { borderColor: t.ember, backgroundColor: confirming ? `${t.ember}22` : 'transparent' },
            pressed && styles.pressed,
          ]}>
          <Ionicons name="checkmark-done-outline" size={18} color={t.ember} />
          <Text style={[styles.clearText, { color: t.ember }, dir]}>
            {confirming ? tr('slipSheet.clearConfirm') : tr('slipSheet.clear')}
          </Text>
        </Pressable>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.lg, fontWeight: '700' },
  list: { maxHeight: 280 },
  listInner: { gap: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  where: { flex: 1, fontSize: font.md, fontWeight: '600' },
  when: { fontSize: font.xs },
  x: { paddingStart: space.xs },
  clear: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
  },
  clearText: { fontSize: font.md, fontWeight: '700', flexShrink: 1 },
  pressed: { opacity: 0.6 },
});
