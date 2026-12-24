import { StyleSheet, View } from 'react-native';

import { localeTag } from '@/lib/i18n';
import {
  displayReminderTime,
  to12Hour,
  withHour12,
  withMeridiem,
  type Meridiem,
  type ReminderTime,
} from '@/lib/reminderTime';
import { useLang, useT } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Chip, Label, Stepper } from '@/ui/kit';

/**
 * Setting a time, on a clock face rather than on the 24-hour count.
 *
 * Both places that ask for a time — the app's daily reminder and a category's
 * own — used to do it with an hour stepper running 0 to 23. That is the number
 * the app *stores*, and it is not a number anyone holds a time in: setting a
 * reminder for half eight in the evening meant counting up to 20. The hour now
 * runs 1 to 12 with AM and PM beside it, which is the same question asked the
 * way it is actually answered.
 *
 * Minutes move in fives. Sixty single taps to cross an hour is not a control,
 * and no one sets a revision reminder for 8:37 — the stepper snaps, so a time
 * restored from an old build lands back on the grid at the first tap rather
 * than being carried along off it.
 *
 * `HH:MM` is still what reaches the database. Nothing below this component
 * knows the clock has a face.
 */
export function TimeField({
  value,
  onChange,
}: {
  value: ReminderTime;
  onChange: (t: ReminderTime) => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const face = to12Hour(value.hour);

  return (
    <>
      <Stepper
        label={tr('reminder.hour')}
        value={face.hour}
        onChange={(hour) => onChange(withHour12(value, hour))}
        min={1}
        max={12}
        wrap
      />
      <Stepper
        label={tr('reminder.minute')}
        value={value.minute}
        onChange={(minute) => onChange({ ...value, minute })}
        min={0}
        max={55}
        step={5}
        wrap
      />

      <View style={styles.row}>
        <Label>{tr('reminder.halfOfDay')}</Label>
        <View style={styles.chips}>
          {(['am', 'pm'] as const).map((m: Meridiem) => (
            <Chip
              key={m}
              label={tr(m === 'am' ? 'time.am' : 'time.pm')}
              selected={face.meridiem === m}
              onPress={() => onChange(withMeridiem(value, m))}
            />
          ))}
        </View>
      </View>

      {/* The answer, in the form the settings row and the notification will use
          it — read back from the same three controls rather than assembled
          separately, so what is shown here cannot drift from what is saved. */}
      <View style={styles.row}>
        <Label>{tr('reminder.remindsAt')}</Label>
        <Text style={[styles.time, { color: t.text }]}>
          {displayReminderTime(value, localeTag(lang))}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chips: { flexDirection: 'row', gap: space.sm },
  time: { fontSize: font.lg, fontWeight: '700' },
});
