import { StyleSheet, View } from 'react-native';

import { putSetting, useSettings } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import { tafsirFor, tafsirKey, TAFSIRS, TR_LANGS } from '@/lib/translation';
import { useLang, useT } from '@/state/langPrefs';
import { space, useTheme } from '@/theme';
import { Body, Card, Chip, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';
import { TranslationChips } from '@/ui/TranslationChips';

/**
 * Which translations open by default, and which tafsir each language opens.
 *
 * The same settings the reader's panel, the ayah popup and the routines already
 * share — a chip changed there shows here and the other way round. This is only
 * the place to find them without opening a page first.
 */
export default function TranslationSettings() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const settings = useSettings();
  return (
    <Screen>
      <SectionHeader>{tr('trSettings.shown')}</SectionHeader>
      <Card>
        <TranslationChips withAyah />
        <Body dim>{tr('trSettings.shownHint')}</Body>
      </Card>

      <SectionHeader>{tr('trSettings.tafsir')}</SectionHeader>
      <Card>
        {TR_LANGS.map((l) => {
          const chosen = tafsirFor(l, settings.get(tafsirKey(l)));
          return (
            <View key={l} style={styles.chips}>
              {TAFSIRS.filter((x) => x.lang === l).map((x) => (
                <Chip
                  key={x.id}
                  label={x.label[lang]}
                  selected={x.id === chosen}
                  color={t.gold}
                  onPress={() => {
                    hapticSelect();
                    void putSetting(tafsirKey(l), String(x.id));
                  }}
                />
              ))}
            </View>
          );
        })}
        <Body dim>{tr('trSettings.tafsirHint')}</Body>
      </Card>

      <Body dim>{tr('trSettings.gesture')}</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
