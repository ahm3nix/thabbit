import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { hapticSelect } from '@/lib/haptics';
import { localeTag } from '@/lib/i18n';
import { displayReminderTime, formatReminderTime, type ReminderTime } from '@/lib/reminderTime';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Button, Chip, Label, Sheet } from '@/ui/kit';
import { TimeField } from '@/ui/TimeField';

/**
 * One reminder as one line: what it is, its time in a pill, and a switch.
 *
 * The Library's adhkar reminders were always like this; the app-wide reminder
 * and Surah al-Kahf on Settings → Reminders were instead a box each of hour and
 * minute steppers, an AM/PM pair and an Update button, always open. Reported
 * 2026-10-16: "the boxes I don't like them, please fix". Every reminder in the
 * app is now this row, and the time is set in a sheet only when it is tapped.
 *
 * `time` is null when the reminder is off; `fallback` is the time the pill
 * shows then, and the one switching it on uses.
 */
export function ReminderRow({
  title,
  sub,
  time,
  fallback,
  presets,
  atPrayer,
  onChange,
}: {
  title: string;
  sub?: string;
  time: ReminderTime | null;
  fallback: ReminderTime;
  /** Quick picks offered at the top of the sheet. */
  presets?: readonly ReminderTime[];
  /**
   * A prayer to ring at instead of a clock time ("At Asr", 2026-12-06). `on` is it
   * chosen now — the pill then names it and `time` is only what a switch-on falls
   * back to. `only` is a reminder tied to its prayer: on or off, with no time to choose.
   */
  atPrayer?: { label: string; on: boolean; onPick: () => void; byDefault?: boolean; only?: boolean };
  /** A new time (on), or null (off). The caller saves it and re-syncs. */
  onChange: (time: ReminderTime | null) => void;
}) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const [open, setOpen] = useState(false);
  const shown = time ?? fallback;
  const byPrayer = atPrayer?.on ?? false;
  const isOn = byPrayer || time !== null;
  // Off, a reminder that starts at its prayer shows the prayer, as switching it on will use.
  const prayerShown = byPrayer || (!isOn && (atPrayer?.byDefault ?? false));
  const fixed = atPrayer?.only ?? false;
  const label = prayerShown ? atPrayer!.label : displayReminderTime(shown, localeTag(lang));

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        disabled={fixed}
        accessibilityLabel={`${title}, ${label}`}
        onPress={() => {
          hapticSelect();
          setOpen(true);
        }}
        style={({ pressed }) => [styles.text, pressed && styles.pressed]}>
        <Text style={[styles.title, { color: t.text }, dir]}>{title}</Text>
        {sub ? <Text style={[styles.sub, { color: t.textDim }, dir]}>{sub}</Text> : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={fixed}
        accessibilityLabel={tr('reminder.setTimeA11y', { name: title })}
        onPress={() => {
          hapticSelect();
          setOpen(true);
        }}
        style={({ pressed }) => [styles.pill, { borderColor: isOn ? t.leaf : t.line }, pressed && styles.pressed]}>
        <Text style={[styles.pillText, { color: isOn ? t.text : t.textDim }]}>{label}</Text>
      </Pressable>
      <Switch
        accessibilityLabel={title}
        value={isOn}
        onValueChange={(on) => (on && atPrayer?.byDefault ? atPrayer.onPick() : onChange(on ? shown : null))}
        trackColor={{ false: t.line, true: t.leaf }}
        thumbColor={t.dark ? '#F1F7F5' : t.surface}
      />
      {open ? (
        <TimeSheet
          title={title}
          initial={shown}
          presets={presets}
          atPrayer={
            atPrayer
              ? {
                  label: atPrayer.label,
                  on: byPrayer,
                  onPick: () => {
                    setOpen(false);
                    atPrayer.onPick();
                  },
                }
              : undefined
          }
          onClose={() => setOpen(false)}
          onSave={(next) => {
            setOpen(false);
            onChange(next);
          }}
        />
      ) : null}
    </View>
  );
}

/** Choosing a time: a few common ones, then the clock face, then Done. */
export function TimeSheet({
  title,
  initial,
  presets,
  atPrayer,
  onClose,
  onSave,
}: {
  title: string;
  initial: ReminderTime;
  presets?: readonly ReminderTime[];
  atPrayer?: { label: string; on: boolean; onPick: () => void };
  onClose: () => void;
  onSave: (time: ReminderTime) => void;
}) {
  const tr = useT();
  const lang = useLang();
  const [time, setTime] = useState<ReminderTime>(initial);
  return (
    <Sheet visible onClose={onClose}>
      <Label>{title}</Label>
      {atPrayer ? (
        <View style={styles.chips}>
          <Chip label={atPrayer.label} selected={atPrayer.on} onPress={atPrayer.onPick} />
        </View>
      ) : null}
      {presets?.length ? (
        <View style={styles.chips}>
          {presets.map((p) => (
            <Chip
              key={formatReminderTime(p)}
              label={displayReminderTime(p, localeTag(lang))}
              selected={p.hour === time.hour && p.minute === time.minute}
              onPress={() => setTime(p)}
            />
          ))}
        </View>
      ) : null}
      <TimeField value={time} onChange={setTime} />
      <Button label={tr('common.done')} icon="checkmark-outline" onPress={() => onSave(time)} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: font.md, fontWeight: '600' },
  sub: { fontSize: font.sm },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 5 },
  pillText: { fontSize: font.sm, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pressed: { opacity: 0.6 },
});
