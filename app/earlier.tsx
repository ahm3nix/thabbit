import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { loggedDays, moveDayToEarlier } from '@/db/reading';
import { queueReminderSync } from '@/db/reminders';
import { addDays, parseDay, type DayStr } from '@/lib/dates';
import { hapticRejected, hapticSaved, hapticSelect } from '@/lib/haptics';
import { localeTag } from '@/lib/i18n';
import { today as todayNow } from '@/state/devClock';
import { useLang, useT } from '@/state/langPrefs';
import { font, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Body, Button, Chip, Label, NumberPad } from '@/ui/kit';

/** How far back the sheet offers days — the span the pace is measured over. */
const DAYS_BACK = 14;

/**
 * "Read on another day?" — for pages logged as one day's reading that were
 * really read on some earlier day nobody recorded.
 *
 * One question per day: how many of that day's pages were really that day's.
 * The rest are marked read before (`moveDayToEarlier`), so the day's count, the
 * pace and the daily target stop counting them while the bar keeps them.
 *
 * Any day of the last fortnight, not just today. It was today-only at first,
 * which meant 148 pages typed in on 2026-10-10 could only be corrected on
 * 2026-10-10 — after midnight the link was gone and that day went on inflating
 * the pace and the "ahead" figure for two weeks.
 *
 * Opened as /earlier?category=3 from Tracking's plan card.
 */
export default function EarlierSheet() {
  const params = useLocalSearchParams<{ category?: string }>();
  const categoryId = Number(params.category);
  const router = useRouter();
  const t = useTheme();
  const tr = useT();
  const lang = useLang();

  const [days, setDays] = useState<{ date: DayStr; pages: number }[] | null>(null);
  const [day, setDay] = useState<DayStr | null>(null);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!Number.isInteger(categoryId)) return;
    const now = todayNow();
    loggedDays(categoryId, addDays(now, -(DAYS_BACK - 1)))
      .then((list) => {
        setDays(list);
        // Today when it has pages, else the newest day that does.
        setDay(list.find((d) => d.date === now)?.date ?? list[0]?.date ?? null);
      })
      .catch(() => setDays([]));
  }, [categoryId]);

  const label = useMemo(() => {
    const now = todayNow();
    return (d: DayStr) => {
      if (d === now) return tr('log.whenToday');
      if (d === addDays(now, -1)) return tr('log.whenYesterday');
      return parseDay(d).toLocaleDateString(localeTag(lang), { weekday: 'short', day: 'numeric', month: 'short' });
    };
  }, [tr, lang]);

  const total = days?.find((d) => d.date === day)?.pages ?? null;
  const keep = Number(text);
  const valid = total !== null && text !== '' && Number.isInteger(keep) && keep >= 0 && keep <= total;
  const moving = valid ? total - keep : 0;

  async function save() {
    if (!valid || moving === 0 || day === null) return;
    setSaving(true);
    try {
      await moveDayToEarlier({ categoryId, date: day, keep });
      // A day's count just went down, so today's reminder may be owed again.
      queueReminderSync();
      await hapticSaved();
      router.back();
    } catch {
      await hapticRejected();
      setSaving(false);
    }
  }

  return (
    <ScrollView style={[styles.sheet, { backgroundColor: t.bar }]} contentContainerStyle={styles.content}>
      <Text style={[styles.heading, { color: t.text }]}>{tr('earlier.title')}</Text>
      {days !== null && !days.length ? <Body dim>{tr('earlier.none')}</Body> : null}
      {days && days.length > 1 ? (
        <View style={styles.chips}>
          {days.map((d) => (
            <Chip
              key={d.date}
              label={`${label(d.date)} · ${d.pages}`}
              selected={d.date === day}
              onPress={() => {
                setDay(d.date);
                setText('');
                hapticSelect();
              }}
            />
          ))}
        </View>
      ) : null}
      {day !== null && total !== null ? (
        <>
          <Body dim>{tr('earlier.body', { day: label(day), count: total })}</Body>
          <Label>{tr('earlier.readThatDay')}</Label>
          <NumberPad value={text} onChange={setText} placeholder="0" />
          {text !== '' && keep > total ? (
            <Text style={[styles.sub, { color: t.ember }]}>{tr('earlier.tooMany', { day: label(day), count: total })}</Text>
          ) : null}
        </>
      ) : null}
      <View style={styles.actions}>
        <Button
          label={tr('earlier.save', { count: moving })}
          icon="checkmark"
          onPress={save}
          disabled={!valid || moving === 0 || saving}
        />
        <Button label={tr('common.cancel')} variant="ghost" onPress={() => router.back()} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  content: { padding: space.lg, paddingBottom: space.xxl, gap: space.md },
  heading: { fontSize: font.xl, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sub: { fontSize: font.sm },
  actions: { gap: space.md, marginTop: space.lg },
});
