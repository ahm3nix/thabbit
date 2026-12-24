import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { readableInkOn } from '@/lib/contrast';
import { hapticSelect } from '@/lib/haptics';
import { isArabicText } from '@/lib/script';
import { font, fonts, palette, panel, picked, radius, space, useTheme } from '@/theme';

type Item = { id: number; name: string; color: string };

/**
 * The user's categories under Memory / Seeing, as a segmented strip like the
 * switch above them rather than loose pills.
 *
 * Asked for 2026-10-24 ("please improve this ui too", over a screenshot of
 * سبق and مراجعة as chips): the pills sat at their own sizes under a
 * full-width switch, and an Amiri name rode low in its pill. Now each
 * category is an equal segment with its colour dot and its name centred, and
 * the chosen one is filled with its own colour. Past three the strip scrolls
 * sideways rather than squeezing the names.
 *
 * Mirrored by `CategorySwitch` in design-preview/app-preview.html.
 */
export function CategorySwitch({
  items,
  selectedId,
  onSelect,
}: {
  items: readonly Item[];
  selectedId: number | undefined;
  onSelect: (id: number) => void;
}) {
  const t = useTheme();
  const scroll = items.length > 3;
  const segments = items.map((c) => {
    const on = c.id === selectedId;
    // The fill is the category's own colour, so the ink has to follow it (see Chip).
    const mark = picked(t, c.color, readableInkOn(c.color, palette.ink, '#FFFFFF'));
    const ink = on ? mark.ink : t.text;
    const arabic = isArabicText(c.name);
    return (
      <Pressable
        key={c.id}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={c.name}
        onPress={() => {
          if (on) return;
          hapticSelect();
          onSelect(c.id);
        }}
        style={({ pressed }) => [
          styles.segment,
          scroll ? styles.scrolling : styles.fill,
          t.dark && { borderRadius: radius.pill },
          on && { backgroundColor: mark.fill, boxShadow: t.dark ? undefined : `0px 3px 10px ${c.color}55` },
          pressed && !on && { backgroundColor: t.surfaceAlt },
        ]}>
        <View style={[styles.dot, { backgroundColor: on && !t.dark ? ink : c.color }, on && styles.dotOn]} />
        <Text
          numberOfLines={1}
          style={[arabic ? styles.arabic : styles.latin, { color: ink }, arabic && { writingDirection: 'rtl' }]}>
          {c.name}
        </Text>
      </Pressable>
    );
  });
  const track = [styles.track, { backgroundColor: t.surface, borderColor: t.line }, t.dark && { ...panel(t), borderRadius: radius.pill }];
  return scroll ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={track} contentContainerStyle={styles.row}>
      {segments}
    </ScrollView>
  ) : (
    <View style={[track, styles.row]}>{segments}</View>
  );
}

const styles = StyleSheet.create({
  track: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: 3, flexGrow: 0 },
  row: { flexDirection: 'row', gap: 3 },
  segment: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    height: 40,
    borderRadius: radius.md - 2,
  },
  fill: { flex: 1, paddingHorizontal: space.sm },
  scrolling: { minWidth: 96, paddingHorizontal: space.lg },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotOn: { opacity: 0.85 },
  latin: { fontSize: font.sm, fontWeight: '700', letterSpacing: 0.4 },
  // A line height of its own: Amiri's tall ascenders otherwise push the name
  // below the middle of the segment, which is what the old pill did.
  arabic: { fontFamily: fonts.arabic, fontSize: 17, lineHeight: 26, fontWeight: '700', includeFontPadding: false },
});
