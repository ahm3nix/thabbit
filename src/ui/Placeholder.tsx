import { StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { font, space, useTheme } from '@/theme';

/**
 * Temporary stand-in for screens that land in later build steps, so the tab
 * shell is navigable end to end from step 1.
 */
export function Placeholder({ title, step }: { title: string; step: string }) {
  const t = useTheme();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: t.text }]}>{title}</Text>
      <Text style={[styles.sub, { color: t.textDim }]}>{step}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: space.xxl, gap: space.sm },
  title: { fontSize: font.xl, fontWeight: '700' },
  sub: { fontSize: font.sm },
});
