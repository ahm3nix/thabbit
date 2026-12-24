import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import { recordHadithRead, undoHadithRead, type HadithReceipt } from '@/db/hadithTrack';
import { hapticSelect } from '@/lib/haptics';
import { dwellMs, placeKey, type Place } from '@/lib/hadithTrack';
import { useT, useTextDir } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';

/**
 * Counts the hadith on screen once it has been open long enough to read, and
 * says so in one line with an Undo — his answer of 2026-10-21: "counted
 * automatically by dwell", for every category whose spans hold it.
 *
 * The timer runs only while the screen is focused and the app in front, and
 * starts over on Prev/Next because the place changes. Undo holds while the
 * hadith stays on screen: the dwell re-running under it (backgrounding, focus)
 * does not count it again. Leaving and coming back to read it properly does.
 */
export function HadithCounter({ place, textLength }: { place: Place; textLength: number }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(true);
  const [receipt, setReceipt] = useState<HadithReceipt | null>(null);
  const [undone, setUndone] = useState(false);
  const handled = useRef<string | null>(null);
  const key = placeKey(place);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setForeground(s === 'active'));
    return () => sub.remove();
  }, []);

  // A new hadith: the old one's line and undo are spent.
  useEffect(() => {
    setReceipt(null);
    setUndone(false);
    handled.current = null;
  }, [key]);

  useEffect(() => {
    if (!focused || !foreground || handled.current === key) return;
    const timer = setTimeout(() => {
      handled.current = key;
      recordHadithRead(place).then(
        (r) => r && setReceipt(r),
        () => {},
      );
    }, dwellMs(textLength));
    return () => clearTimeout(timer);
    // `place` is a fresh object each render; `key` is its identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, foreground, key, textLength]);

  if (undone) {
    return <Text style={[styles.line, { color: t.textDim }, dir]}>{tr('htrack.undone')}</Text>;
  }
  if (!receipt) return null;
  return (
    <View style={styles.row}>
      <Text style={[styles.line, styles.flex, { color: t.leaf }, dir]}>
        {tr('htrack.counted', { names: receipt.counted.map((c) => c.name).join(', ') })}
      </Text>
      <Pressable
        accessibilityRole="button"
        hitSlop={12}
        onPress={() => {
          void hapticSelect();
          void undoHadithRead(receipt).then(() => {
            setReceipt(null);
            setUndone(true);
          });
        }}
      >
        <Text style={[styles.line, styles.undo, { color: t.gold }]}>{tr('read.undo')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  line: { fontSize: font.sm },
  undo: { fontWeight: '700' },
});
