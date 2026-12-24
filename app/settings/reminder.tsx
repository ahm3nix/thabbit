import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { activeCategoriesQuery } from '@/db/categories';
import { syncRemindersFromDb } from '@/db/reminders';
import { SETTING_KAHF_REMIND } from '@/db/seed';
import { putSetting, useSettings } from '@/db/settings';
import { hapticSaved, hapticSelect } from '@/lib/haptics';
import {
  displayReminderTime,
  formatReminderTime,
  parseReminderTime,
  parseReminderTimes,
  type ReminderTime,
} from '@/lib/reminderTime';
import { ensurePermission, playReminderSound } from '@/lib/reminders';
import { parseDays } from '@/lib/weekdays';
import { localeTag } from '@/lib/i18n';
import { DAILY_SESSIONS, SESSIONS, type SessionKey } from '@/lib/duaContent';
import { DEFAULT_REMIND, remindKey, REMIND_AT_ASR, remindValue } from '@/lib/duaRoutine';
import { formatPrayerTime, PRAYER_ALERT_KEY, PRAYER_ALERT_WHICH_KEY, PRAYER_LOC_KEY } from '@/lib/prayer';
import { useFeaturePrefs } from '@/state/featurePrefs';
import { useLang, useT } from '@/state/langPrefs';
import { space } from '@/theme';
import { type IconName } from '@/ui/categoryOptions';
import { pick } from '@/ui/dua';
import { NavRow } from '@/ui/NavRow';
import { Body, Button, Card, SectionHeader } from '@/ui/kit';
import { NotificationsBlocked } from '@/ui/NotificationsBlocked';
import { ReminderRow } from '@/ui/ReminderRow';
import { Screen } from '@/ui/Screen';

/** The times a hafiz actually revises — after fajr, mid-morning, after isha. */
/**
 * Every reminder the app can ring, on one screen.
 *
 * It used to be the app-wide reminder alone, with a sound section naming the
 * adhan and the adhkar beside it — so it read as though every reminder were
 * this one, and as though the adhan were something it set. Reported on device,
 * 2026-10-10: "what is that … for categories whats that reminder". Now each of
 * the four kinds has its own section saying what it is and where it is set,
 * and the adhan's switch lives here too, with what is really queued.
 */
export default function ReminderSettings() {
  const tr = useT();
  const lang = useLang();
  const router = useRouter();
  const settings = useSettings();
  const features = useFeaturePrefs((s) => s.features);
  const { data: categories } = useLiveQuery(activeCategoriesQuery);
  const locale = localeTag(lang);
  const kahfValue = settings.get(SETTING_KAHF_REMIND);
  const kahfAt = kahfValue ? parseReminderTime(kahfValue) : undefined;

  // What was being tried when Android said no: turning the reminder on is finished once allowed.
  const [denied, setDenied] = useState<'on' | null>(null);
  const [retry, setRetry] = useState<(() => void) | null>(null);

  const timeOrOff = (value: string | null | undefined) => {
    const parsed = value ? parseReminderTime(value) : undefined;
    return parsed ? displayReminderTime(parsed, locale) : tr('reminder.off');
  };

  /** A category's times, after its days when it has any: "Fri · 7:00 AM, 1:30 PM". */
  const categorySub = (c: { remindAt: string | null; days: string | null }) => {
    const times = parseReminderTimes(c.remindAt);
    if (!times.length) return tr('reminder.off');
    const list = times.map((x) => displayReminderTime(x, locale)).join(lang === 'en' ? ', ' : '، ');
    const days = parseDays(c.days);
    return days ? `${days.map((d) => tr(`day.short.${d}` as 'day.short.5')).join(lang === 'en' ? ', ' : '، ')} · ${list}` : list;
  };

  /** Asks for notifications when switching on; remembers what to finish once allowed. */
  async function allowed(finish: () => void): Promise<boolean> {
    setDenied(null);
    if (await ensurePermission()) return true;
    setDenied('on');
    setRetry(() => finish);
    return false;
  }

  async function setAdhkar(key: SessionKey, next: ReminderTime | typeof REMIND_AT_ASR | null) {
    if (next && !(await allowed(() => void setAdhkar(key, next)))) return;
    // Off is the row's absence, as in Library — one setting, never two out of step.
    await putSetting(remindKey(key), next === REMIND_AT_ASR ? REMIND_AT_ASR : next ? formatReminderTime(next) : '');
    await syncRemindersFromDb();
    if (next) await hapticSaved();
    else hapticSelect();
  }

  async function setKahf(next: ReminderTime | null) {
    if (next && !(await allowed(() => void setKahf(next)))) return;
    await putSetting(SETTING_KAHF_REMIND, next ? formatReminderTime(next) : '');
    await syncRemindersFromDb();
    if (next) await hapticSaved();
    else hapticSelect();
  }

  return (
    <Screen>
      {denied ? (
        <NotificationsBlocked
          onGranted={() => {
            setDenied(null);
            retry?.();
          }}
        />
      ) : null}

      <SectionHeader>{tr('reminder.categoriesHead')}</SectionHeader>
      <Body dim>{tr('reminder.categoriesHint')}</Body>
      {categories?.length ? (
        <View style={styles.rows}>
          {categories.map((c) => (
            <NavRow
              key={c.id}
              icon={c.icon as IconName}
              tone={c.color}
              title={c.name}
              sub={categorySub(c)}
              onPress={() => router.push(`/settings/category/${c.id}`)}
            />
          ))}
        </View>
      ) : (
        <Body dim>{tr('reminder.noCategories')}</Body>
      )}

      {features.dua ? (
        <>
          <SectionHeader>{tr('reminder.adhkarHead')}</SectionHeader>
          <Body dim>{tr('reminder.adhkarHint')}</Body>
          <Card>
            {DAILY_SESSIONS.map((key) => {
              const raw = remindValue(key, settings.get(remindKey(key)));
              const time = parseReminderTime(raw || undefined) ?? null;
              return (
                <ReminderRow
                  key={key}
                  title={pick(SESSIONS[key].name, lang)}
                  sub={pick(SESSIONS[key].when, lang)}
                  time={time}
                  fallback={parseReminderTime(DEFAULT_REMIND[key])!}
                  atPrayer={
                    key === 'evening'
                      ? {
                          label: tr('reminder.atAsr'),
                          on: raw === REMIND_AT_ASR,
                          onPick: () => void setAdhkar(key, REMIND_AT_ASR),
                          // The evening adhkar's time begins at Asr (Qaf 50:39, "before its setting"),
                          // so switching it on starts there (his pick, 2026-12-06).
                          byDefault: true,
                          // And only there: a time of its own is no longer offered (2026-12-22).
                          only: true,
                        }
                      : undefined
                  }
                  onChange={(next) => void setAdhkar(key, next)}
                />
              );
            })}
          </Card>
        </>
      ) : null}

      {features.prayer ? (
        <>
          <SectionHeader>{tr('reminder.adhanHead')}</SectionHeader>
          {/* The adhan, iqama and Tahajjud settings live on the Prayer times
              screen only — they were here as well, and two copies of one set
              of switches confused him (2026-11-23). This just points there. */}
          <Card>
            <Body dim>{tr('reminder.adhanMoved')}</Body>
            <Button
              label={tr('reminder.adhanOpen')}
              icon="time-outline"
              variant="primary"
              onPress={() => router.push('/prayer')}
            />
          </Card>
        </>
      ) : null}

      <SectionHeader>{tr('kahf.head')}</SectionHeader>
      <Card>
        <ReminderRow
          title={tr('kahf.switch')}
          sub={tr('kahf.hint')}
          time={kahfAt ?? null}
          fallback={kahfAt ?? { hour: 9, minute: 0 }}
          presets={KAHF_PRESETS}
          onChange={(next) => void setKahf(next)}
        />
      </Card>

      <Button
        label={tr('card.test')}
        icon="notifications-outline"
        variant="ghost"
        onPress={() => {
          hapticSelect();
          void playReminderSound('evening');
        }}
      />
      <Body dim>{tr('reminder.skipNote')}</Body>
    </Screen>
  );
}

const KAHF_PRESETS: ReminderTime[] = [
  { hour: 7, minute: 0 },
  { hour: 9, minute: 0 },
  { hour: 11, minute: 0 },
  { hour: 15, minute: 0 },
];

const styles = StyleSheet.create({
  rows: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
