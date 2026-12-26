import { StyleSheet, View } from 'react-native';

import { type Key } from '@/lib/i18n';
import { RULES, type Rule } from '@/mushaf/live/rules';
import { TAJWEED_COLOURS } from '@/mushaf/live/tajweedColours';
import { useT, useTextDir } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';

const RULE_NAME: Record<Rule, Key> = {
  madd6: 'tajweed.madd6',
  madd45: 'tajweed.madd45',
  madd246: 'tajweed.madd246',
  madd2: 'tajweed.madd2',
  ghunnah: 'tajweed.ghunnah',
  silent: 'tajweed.silent',
  heavy: 'tajweed.heavy',
  qalqalah: 'tajweed.qalqalah',
};

/** What each colour on the drawn mushaf page means. On Features and on About, public build only. */
export function TajweedKey() {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const colours = TAJWEED_COLOURS[t.dark ? 'dark' : 'light'];
  return (
    <View style={styles.key}>
      {RULES.map((r) => (
        <View key={r} style={styles.row}>
          <View style={[styles.dot, { backgroundColor: colours[r] }]} />
          <Text style={[styles.text, { color: t.text }, dir]}>{tr(RULE_NAME[r])}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  key: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 14, height: 14, borderRadius: 7 },
  text: { fontSize: font.sm, flex: 1 },
});
