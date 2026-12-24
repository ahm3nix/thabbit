import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { putSetting, useSettings } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import {
  formatHijri,
  formatHijriAr,
  HIJRI_OFFSET_KEY,
  HIJRI_OFFSETS,
  hijriOf,
  parseHijriOffset,
} from '@/lib/hijri';
import { useToday } from '@/state/devClock';
import { useT } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Arabic, Body, Button, Chip } from '@/ui/kit';

/**
 * Moves the Hijri date by a day or two to match the local moon sighting.
 *
 * Opened by tapping the date on Today or the Prayer screen. The date it shows
 * moves as the chips are tapped, so the right one can be picked by eye. See
 * `HIJRI_OFFSET_KEY` for why this cannot be worked out on the phone.
 */
export default function HijriSheet() {
  const router = useRouter();
  const t = useTheme();
  const tr = useT();
  const today = useToday();
  const settings = useSettings();
  const offset = parseHijriOffset(settings.get(HIJRI_OFFSET_KEY));
  const hijri = hijriOf(today, offset);

  return (
    <ScrollView style={[styles.sheet, { backgroundColor: t.bar }]} contentContainerStyle={styles.content}>
      <Text style={[styles.heading, { color: t.text }]}>{tr('hijri.title')}</Text>
      <View style={styles.date}>
        <Arabic size={26} color={t.gold}>
          {formatHijriAr(hijri)}
        </Arabic>
        <Text style={[styles.latin, { color: t.text }]}>{formatHijri(hijri)}</Text>
      </View>
      <View style={styles.chips}>
        {HIJRI_OFFSETS.map((n) => (
          <Chip
            key={n}
            label={n === 0 ? tr('hijri.asCalculated') : n > 0 ? `+${n}` : `${n}`}
            selected={n === offset}
            onPress={() => {
              hapticSelect();
              void putSetting(HIJRI_OFFSET_KEY, String(n));
            }}
          />
        ))}
      </View>
      <Body dim>{tr('hijri.hint')}</Body>
      <Button label={tr('common.done')} variant="ghost" onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  content: { padding: space.lg, paddingBottom: space.xxl, gap: space.md },
  heading: { fontSize: font.xl, fontWeight: '700' },
  date: { alignItems: 'center', gap: space.xs, paddingVertical: space.md },
  latin: { fontSize: font.md, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
});
