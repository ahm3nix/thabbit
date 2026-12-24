import { StyleSheet, View } from 'react-native';

import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { Text } from '@/ui/AppText';
import { SETTING_THEME } from '@/db/seed';
import { putSetting } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import { useT } from '@/state/langPrefs';
import { THEME_MODES, useThemePrefs, type ThemeMode } from '@/state/themePrefs';
import { GenderPicker } from '@/ui/GenderPicker';
import { font, radius, space, useTheme } from '@/theme';
import { Body, Card, Chip, Label, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/** Catalogue keys rather than strings, so the hints follow the language. */
const HINT = {
  system: 'theme.systemHint',
  light: 'theme.lightHint',
  dark: 'theme.darkHint',
} as const;

const NAME = {
  system: 'theme.system',
  light: 'theme.light',
  dark: 'theme.dark',
} as const;

/**
 * Light or dark.
 *
 * The mushaf pages are cream scans and are never inverted — that would wreck the
 * tajwid colour coding — so this dresses the app around them rather than
 * changing them. The reader's own dim control is the night setting for the page
 * itself.
 */
export default function ThemeSettings() {
  const t = useTheme();
  const tr = useT();
  const { mode, setMode } = useThemePrefs();

  async function choose(next: ThemeMode) {
    // The store first, so the screen repaints under the finger; the write is the
    // record of it and nothing waits on the disk.
    setMode(next);
    hapticSelect();
    await putSetting(SETTING_THEME, next);
  }

  return (
    <Screen>
      <View style={styles.chips}>
        {THEME_MODES.map((m) => (
          <Chip
            key={m}
            label={tr(NAME[m])}
            selected={m === mode}
            onPress={() => choose(m)}
          />
        ))}
      </View>

      <Body dim>{tr(HINT[mode])}</Body>

      <SectionHeader>{tr('gender.section')}</SectionHeader>
      <GenderPicker />
      <Body dim>{tr(IS_PUBLIC_EDITION ? 'gender.hintPublic' : 'gender.hint')}</Body>

      <SectionHeader>{tr('theme.preview')}</SectionHeader>
      <Card>
        <Label tone={t.textDim}>Sabaq</Label>
        <Text style={[styles.where, { color: t.text }]}>Al-Baqarah 141</Text>
        <View style={styles.swatches}>
          {t.strengthRamp.map((c, i) => (
            <View
              key={i}
              style={[styles.swatch, { backgroundColor: c, borderColor: t.line }]}
            />
          ))}
        </View>
        <Body dim>{tr('theme.wallInTheme')}</Body>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  where: { fontSize: font.lg, fontWeight: '700' },
  swatches: { flexDirection: 'row', gap: space.xs, marginTop: space.xs },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
