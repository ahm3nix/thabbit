import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTextDir } from '@/state/langPrefs';
import { font, fonts, panel, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';

/** One tappable box in the Library and the lists under it. */
export function NavRow({
  icon,
  title,
  tag,
  sub,
  detail,
  tone,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  /** The Arabic word beside an English name. */
  tag?: string;
  sub: string;
  detail?: React.ReactNode;
  tone?: string;
  onPress: () => void;
}) {
  const t = useTheme();
  const dir = useTextDir();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        panel(t),
        pressed && styles.pressed,
      ]}>
      <Ionicons name={icon} size={20} color={tone ?? t.leaf} />
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: t.text }, dir]}>
          {title}
          {tag ? <Text style={{ fontFamily: fonts.arabic, color: t.gold, fontSize: 18 }}>{`  ${tag}`}</Text> : null}
        </Text>
        <Text style={[styles.rowSub, { color: t.textDim }, dir]}>{sub}</Text>
      </View>
      {detail}
      <Ionicons name="chevron-forward" size={18} color={t.textDim} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: font.md, fontWeight: '600' },
  rowSub: { fontSize: font.sm },
  pressed: { opacity: 0.6 },
});
