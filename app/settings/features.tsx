import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';

import { clearSnapshots } from '@/db/autoBackup';
import { syncRemindersFromDb } from '@/db/reminders';
import { clearTafsir, tafsirStorageBytes } from '@/db/tafsir';
import { putSetting } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import { type Key } from '@/lib/i18n';
import { useT } from '@/state/langPrefs';
import {
  FEATURE_GROUPS as GROUPS,
  SHOWN_FEATURES,
  featureSettingKey,
  featureSettingValue,
  useFeaturePrefs,
  type FeatureKey,
} from '@/state/featurePrefs';
import { font, panel, radius, space, useTheme } from '@/theme';
import { Body, Button, Card, SectionHeader, SwitchRow } from '@/ui/kit';
import { Screen } from '@/ui/Screen';
import { TajweedKey } from '@/ui/TajweedKey';

/**
 * Extras — the eight things the app does beyond recording what you read, each
 * with the switch that stops it.
 *
 * **One screen, not eight.** A switch buried in the screen its feature happens
 * to appear on is a switch nobody can find twice: the person looking for it is
 * usually the person who wants the feature *gone*, and they are looking for it
 * precisely because they no longer remember where it came from. So every one of
 * them is here, named by what it does, with a line underneath saying what stops
 * happening.
 *
 * Each row is also still discoverable in place — the wall has its own toggle,
 * the reader has its own buttons — but this is the page that answers "how do I
 * turn that off".
 */

const LABEL: Record<FeatureKey, Key> = {
  strength: 'features.strength',
  rating: 'features.rating',
  mistakes: 'features.mistakes',
  tasmee: 'features.tasmee',
  ayahJump: 'features.ayahJump',
  hideKey: 'features.hideKey',
  tajweed: 'features.tajweed',
  autoBackup: 'features.autoBackup',
  summary: 'features.summary',
  timing: 'features.timing',
  dua: 'features.dua',
  translation: 'features.translation',
  prayer: 'features.prayer',
};

const HINT: Record<FeatureKey, Key> = {
  strength: 'features.strengthHint',
  rating: 'features.ratingHint',
  mistakes: 'features.mistakesHint',
  tasmee: 'features.tasmeeHint',
  ayahJump: 'features.ayahJumpHint',
  hideKey: 'features.hideKeyHint',
  tajweed: 'features.tajweedHint',
  autoBackup: 'features.autoBackupHint',
  summary: 'features.summaryHint',
  timing: 'features.timingHint',
  dua: 'features.duaHint',
  translation: 'features.translationHint',
  prayer: 'features.prayerHint',
};

const ICON: Record<FeatureKey, keyof typeof Ionicons.glyphMap> = {
  strength: 'pulse-outline',
  rating: 'help-circle-outline',
  mistakes: 'alert-circle-outline',
  tasmee: 'eye-off-outline',
  ayahJump: 'navigate-outline',
  hideKey: 'crop-outline',
  tajweed: 'color-palette-outline',
  autoBackup: 'shield-checkmark-outline',
  summary: 'share-social-outline',
  timing: 'stopwatch-outline',
  dua: 'library-outline',
  translation: 'language-outline',
  prayer: 'time-outline',
};

/**
 * Which features only really work once another is on.
 *
 * Not a dependency the app enforces — switching the rating off does not switch
 * the wall off, and it must not, because the wall still shows how long ago a
 * page was read. It is a note, shown under the row, so somebody turning one on
 * on its own is told why it looks thin rather than left to conclude it is
 * broken.
 */
const WANTS_RATING: FeatureKey[] = ['strength'];



export default function FeatureSettings() {
  const t = useTheme();
  const tr = useT();
  const { features, setFeature } = useFeaturePrefs();

  const on = SHOWN_FEATURES.filter((f) => features[f]).length;
  // Read once per visit: the folder only grows while tafsir is being opened, which is not here.
  const [tafsirBytes, setTafsirBytes] = useState(() => tafsirStorageBytes());

  function toggle(feature: FeatureKey, next: boolean) {
    hapticSelect();
    // The store first, so the switch moves under the finger; the settings row is
    // the record of it and nothing on screen waits for the disk. The same order
    // the theme screen uses, and for the same reason.
    setFeature(feature, next);
    void putSetting(featureSettingKey(feature), featureSettingValue(next));
    /*
     * Turning automatic copies off takes the copies with it.
     *
     * The alternative is a folder of files nobody knows about, kept by a
     * feature the user has switched off — which is the thing the switch was
     * asked to stop. Backups saved to the user's own storage are untouched:
     * those were asked for one at a time and are not this feature's to delete.
     */
    if (feature === 'autoBackup' && !next) clearSnapshots();
    // The ruqyah reminders come and go with the tab they belong to.
    if (feature === 'dua' || feature === 'prayer') void syncRemindersFromDb();
  }

  return (
    <Screen>
      <Card>
        <Body dim>{tr('features.intro')}</Body>
      </Card>

      {GROUPS.map((group) => (
      <View key={group.title} style={styles.list}>
        <SectionHeader>{tr(group.title)}</SectionHeader>
        {group.keys.map((feature) => (
          <View
            key={feature}
            style={[styles.row, panel(t)]}>
            <View style={styles.head}>
              <Ionicons
                name={ICON[feature]}
                size={18}
                color={features[feature] ? t.leaf : t.textDim}
              />
              <View style={styles.switchWrap}>
                <SwitchRow
                  label={tr(LABEL[feature])}
                  hint={tr(HINT[feature])}
                  value={features[feature]}
                  onValueChange={(v) => toggle(feature, v)}
                />
              </View>
            </View>
            {/* Only when it would actually help: a note under a row that is off
                is advice about a feature nobody is using. */}
            {WANTS_RATING.includes(feature) && features[feature] && !features.rating ? (
              <Text style={[styles.note, { color: t.gold }]}>{tr('features.needsRating')}</Text>
            ) : null}
            {/* What each colour on the page means. */}
            {feature === 'tajweed' && features.tajweed ? (
              <TajweedKey />
            ) : null}
            {/* Downloaded tafsir is a cache, but a large one, and it is the
                user's storage: say how much and let it go. Shown whether or not
                the switch is on, because turning it off leaves the files. */}
            {feature === 'translation' && tafsirBytes > 0 ? (
              <View style={styles.storage}>
                <Text style={[styles.note, { color: t.textDim }]}>
                  {tr('features.tafsirStored', { size: `${(tafsirBytes / 1024 / 1024).toFixed(1)} MB` })}
                </Text>
                <Button
                  label={tr('features.tafsirClear')}
                  icon="trash-outline"
                  variant="ghost"
                  onPress={() => {
                    clearTafsir();
                    setTafsirBytes(tafsirStorageBytes());
                  }}
                />
              </View>
            ) : null}
          </View>
        ))}
      </View>
      ))}

      {on === 0 ? <Body dim>{tr('features.allOff')}</Body> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  row: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.lg,
    gap: space.sm,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  switchWrap: { flex: 1 },
  note: { fontSize: font.xs },
  storage: { gap: space.sm },
});
