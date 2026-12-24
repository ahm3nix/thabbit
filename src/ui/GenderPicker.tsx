import { Pressable, StyleSheet, View } from 'react-native';

import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { SETTING_GENDER } from '@/db/seed';
import { putSetting } from '@/db/settings';
import { queueReminderSync } from '@/db/reminders';
import { hapticSelect } from '@/lib/haptics';
import { useGenderPrefs, type Gender } from '@/state/genderPrefs';
import { useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, picked, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';

/**
 * The two answers to "who is using Ta'ahud?", side by side — on onboarding, on
 * Today until it is answered, and in Settings → Theme.
 *
 * The store first, so the ground repaints under the finger, then the record;
 * then the reminder queue, because every queued notification rings on a channel
 * whose voice is the old answer's. See `src/state/genderPrefs.ts`.
 */
export function GenderPicker({ onPicked }: { onPicked?: (g: Gender) => void }) {
  const t = useTheme();
  const tr = useT();
  const { gender, setGender } = useGenderPrefs();

  const mark = picked(t, t.leaf, t.onLeaf);
  const pick = (g: Gender) => {
    hapticSelect();
    setGender(g);
    void putSetting(SETTING_GENDER, g);
    queueReminderSync(500);
    onPicked?.(g);
  };

  return (
    <View style={styles.row}>
      {(['man', 'woman'] as const).map((g) => {
        const on = gender === g;
        return (
          <Pressable
            key={g}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => pick(g)}
            style={({ pressed }) => [
              styles.option,
              { borderColor: on ? mark.border : t.line, backgroundColor: on ? mark.fill : t.surfaceAlt },
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.label, { color: on ? mark.ink : t.text }]}>{tr(g === 'man' ? 'gender.man' : 'gender.woman')}</Text>
            <Text style={[styles.arabic, { color: on ? mark.ink : t.textDim }]}>{g === 'man' ? 'رَجُل' : 'امرأة'}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The question and the picker, for a card that asks it. */
export function GenderQuestion({ onPicked }: { onPicked?: (g: Gender) => void }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  return (
    <View style={styles.question}>
      <Text style={[styles.ask, { color: t.text }, dir]}>{tr('gender.ask')}</Text>
      <GenderPicker onPicked={onPicked} />
      <Text style={[styles.hint, { color: t.textDim }, dir]}>{tr(IS_PUBLIC_EDITION ? 'gender.hintPublic' : 'gender.hint')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  option: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  label: { fontSize: font.md, fontWeight: '700' },
  arabic: { fontFamily: fonts.arabic, fontSize: font.md, lineHeight: 26 },
  pressed: { opacity: 0.7 },
  question: { gap: space.md },
  ask: { fontSize: font.lg, fontWeight: '700' },
  hint: { fontSize: font.sm },
});
