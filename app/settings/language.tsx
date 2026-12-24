import { StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { syncRemindersFromDb } from '@/db/reminders';
import { SETTING_LANGUAGE } from '@/db/seed';
import { putSetting } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import { LANG_NAME, LANG_PREFS, type LangPref } from '@/lib/i18n';
import { useLangPrefs, useSystemLang, useT, useTextDir } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Body, Card, Chip, SectionHeader } from '@/ui/kit';
import { Screen } from '@/ui/Screen';

/**
 * English or Arabic, or whatever the phone is set to.
 *
 * The whole screen re-words itself under the finger — there is no reload, and no
 * "restart the app to apply", because nothing here touches `I18nManager`. See
 * `src/state/langPrefs.ts` for why that is deliberate rather than a shortcut,
 * and `language.mirrorNote` for how it is put to the user.
 */
export default function LanguageSettings() {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  const { pref, setPref } = useLangPrefs();
  const system = useSystemLang();

  async function choose(next: LangPref) {
    // The store first, so the screen changes language under the finger; the
    // write is the record of it and nothing waits on the disk.
    setPref(next);
    hapticSelect();
    await putSetting(SETTING_LANGUAGE, next);
    // A notification's words are written when it is scheduled, not when it
    // fires, so the category reminders already sitting in Android's queue are
    // still in the old language until they are written out again.
    await syncRemindersFromDb();
  }

  /**
   * Each language's hint is written *in that language*, so the sentence
   * confirming your choice is itself a sample of what you chose. A lookup
   * rather than a chain of ternaries: with three languages the chain was
   * already one `else` away from silently showing English for Urdu.
   */
  const HINT = { en: 'language.enHint', ar: 'language.arHint', ur: 'language.urHint' } as const;
  const hint =
    pref === 'system' ? tr('language.systemHint', { resolved: LANG_NAME[system] }) : tr(HINT[pref]);

  return (
    <Screen>
      <View style={styles.chips}>
        {LANG_PREFS.map((p) => (
          <Chip
            key={p}
            label={p === 'system' ? tr('language.system') : LANG_NAME[p]}
            selected={p === pref}
            onPress={() => void choose(p)}
          />
        ))}
      </View>

      <Body dim>{hint}</Body>
      <Body dim>{tr('language.mirrorNote')}</Body>

      <SectionHeader>{tr('language.preview')}</SectionHeader>
      <Card>
        {/* Real lines from Today and Tracking rather than lorem: the point of a
            preview is to show whether the interface reads well, and it is the
            long explanatory sentences that decide that, not the labels. */}
        <Text style={[styles.big, { color: t.text }, dir]}>{tr('tracking.notYet')}</Text>
        <Body dim>{tr('tracking.noPaceYet')}</Body>
        <Body dim>{tr('today.notStarted')}</Body>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  big: { fontSize: font.xl, fontWeight: '700' },
});
