import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { prayerConfigFrom } from '@/db/prayer';
import { syncRemindersFromDb } from '@/db/reminders';
import { putSetting, useSettings } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import { formatHijri, formatHijriAr, HIJRI_OFFSET_KEY, hijriOf, parseHijriOffset } from '@/lib/hijri';
import { formatReminderTime, parseReminderTime } from '@/lib/reminderTime';
import { localeTag, type Key } from '@/lib/i18n';
import {
  currentPrayer,
  eidPrayerAt,
  eidSoon,
  formatPrayerTime,
  ISHRAQ_CHOICES,
  ishraqAt,
  tahajjudFor,
  METHODS,
  parseIshraqMinutes,
  PRAYER_EID_TIME_KEY,
  PRAYER_TAHAJJUD_TIME_KEY,
  ALERT_PRAYERS,
  iqamaAt,
  isFriday,
  parseIqama,
  parseIqamaRemind,
  serializeIqama,
  IQAMA_MAX_MIN,
  PRAYER_IQAMA_KEY,
  PRAYER_IQAMA_REMIND_KEY,
  PRAYER_JUMUAH_TIME_KEY,
  PRAYER_ISHRAQ_KEY,
  nextPrayer,
  PRAYER_ALERT_KEY,
  PRAYER_MADHAB_KEY,
  PRAYER_METHOD_KEY,
  PRAYERS,
  prayerDay,
  type MadhabName,
  type Method,
} from '@/lib/prayer';
import { ensurePermission } from '@/lib/reminders';
import { useToday } from '@/state/devClock';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, picked, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { CityPicker } from '@/ui/CityPicker';
import { Arabic, Body, Button, Card, Chip, SectionHeader, Stepper, SwitchRow } from '@/ui/kit';
import { PRAYER_LABEL, untilText, useLocate, useMinute } from '@/ui/PrayerCard';
import { PrayerAlertsCard } from '@/ui/PrayerAlertsCard';
import { ReminderRow } from '@/ui/ReminderRow';
import { Screen } from '@/ui/Screen';

const METHOD_LABEL = Object.fromEntries(METHODS.map((m) => [m, `prayer.m.${m}`])) as Record<Method, Key>;

/** Today's six times, where they were worked out for, and how. */
export default function PrayerScreen() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const settings = useSettings();
  const today = useToday();
  const now = useMinute();
  const { busy, result, locate } = useLocate();
  const config = prayerConfigFrom((k) => settings.get(k));
  const locale = localeTag(lang);
  const router = useRouter();
  const hijri = hijriOf(today, parseHijriOffset(settings.get(HIJRI_OFFSET_KEY)));

  async function save(key: string, value: string) {
    hapticSelect();
    await putSetting(key, value);
    await syncRemindersFromDb();
  }

  const locateButton = (
    <Button
      label={busy ? tr('prayer.locating') : config ? tr('prayer.updateLocation') : tr('prayer.setLocation')}
      icon="locate-outline"
      variant={config ? 'ghost' : 'primary'}
      disabled={busy}
      onPress={() => void locate()}
    />
  );
  const locateError =
    result === 'denied' || result === 'off' || result === 'failed' ? <Body>{tr(`prayer.${result}`)}</Body> : null;

  if (!config) {
    return (
      <Screen>
        <Card>
          <Body dim>{tr('prayer.intro')}</Body>
          {locateError}
          {locateButton}
        </Card>
        <Card>
          <CityPicker />
        </Card>
      </Screen>
    );
  }

  const times = prayerDay(config, today);
  const next = nextPrayer(config, today, now);
  const current = currentPrayer(config, today, now);
  const ishraqMin = parseIshraqMinutes(settings.get(PRAYER_ISHRAQ_KEY));
  const ishraq = ishraqAt(times, ishraqMin);
  // An Eid in the next ten days: its row on the day, its time to set before it.
  const eid = eidSoon(today, parseHijriOffset(settings.get(HIJRI_OFFSET_KEY)), 10);
  const eidTime = settings.get(PRAYER_EID_TIME_KEY);
  const eidAt = eid ? eidPrayerAt(eid.day, prayerDay(config, eid.day), eidTime, ishraqMin) : null;
  const tahajjudTime = settings.get(PRAYER_TAHAJJUD_TIME_KEY);
  const tahajjud = tahajjudFor(config, today, now, tahajjudTime);
  // The last third, for the picker to start from when no time is set yet.
  const lastThird = tahajjudFor(config, today, now);
  const iqama = parseIqama(settings.get(PRAYER_IQAMA_KEY));
  const jumuahTime = settings.get(PRAYER_JUMUAH_TIME_KEY);
  const remind = parseIqamaRemind(settings.get(PRAYER_IQAMA_REMIND_KEY));
  const friday = isFriday(today);
  const jumuahAt = iqamaAt(today, times, 'dhuhr', iqama, jumuahTime);

  return (
    <Screen>
      <Card>
        <Text style={[styles.place, { color: t.text }, dir]}>{config.place.place || tr('prayer.here')}</Text>
        <Text style={[styles.coords, { color: t.textDim }]}>
          {`${config.place.lat.toFixed(3)}, ${config.place.lng.toFixed(3)}`}
        </Text>
        {/* Today's Hijri date; tapped to match the local moon sighting. */}
        <Pressable
          accessibilityRole="button"
          accessibilityHint={tr('hijri.a11y')}
          onPress={() => router.push('/hijri')}
          style={({ pressed }) => [styles.hijri, pressed && { opacity: 0.6 }]}>
          <Arabic size={20} color={t.gold}>
            {formatHijriAr(hijri)}
          </Arabic>
          <Text style={[styles.hijriLatin, { color: t.textDim }]}>{formatHijri(hijri)}</Text>
        </Pressable>
        {PRAYERS.flatMap((p) =>
          p === 'sunrise' ? [p, 'ishraq' as const] : p === 'isha' ? [p, 'tahajjud' as const] : [p],
        ).map((p) => {
          if (p === 'tahajjud') {
            return (
              <View key={p} style={[styles.row, { borderColor: t.line }]}>
                <Text style={[styles.name, { color: t.text }]}>{tr('prayer.tahajjud')}</Text>
                <Text style={[styles.time, { color: t.text }]}>{formatPrayerTime(tahajjud, locale)}</Text>
              </View>
            );
          }
          if (p === 'ishraq') {
            return (
              <View key={p} style={[styles.row, { borderColor: t.line }]}>
                <Text style={[styles.name, { color: t.text }]}>{tr('prayer.ishraq')}</Text>
                <Text style={[styles.time, { color: t.text }]}>{formatPrayerTime(ishraq, locale)}</Text>
              </View>
            );
          }
          // The next one is filled, as on Today's card; the one in progress says
          // "Now" in gold beside its time.
          const isNext = p === next.name && next.at.getTime() === times[p].getTime();
          const isNow = p === current;
          return (
            <View
              key={p}
              style={[styles.row, { borderColor: t.line }, isNext && { backgroundColor: picked(t, t.leaf, t.onLeaf).fill }]}>
              <Text style={[styles.name, { color: isNext ? picked(t, t.leaf, t.onLeaf).ink : t.text }]}>
                {p === 'dhuhr' && friday ? tr('prayer.jumuah') : tr(PRAYER_LABEL[p])}
              </Text>
              <Text style={[styles.until, { color: isNext ? picked(t, t.leaf, t.onLeaf).ink : t.gold }]}>
                {isNext ? untilText(tr, next.at.getTime() - now.getTime()) : isNow ? tr('prayer.now') : ''}
              </Text>
              <View style={styles.times}>
                <Text style={[styles.time, { color: isNext ? picked(t, t.leaf, t.onLeaf).ink : t.text }]}>{formatPrayerTime(times[p], locale)}</Text>
                {p !== 'sunrise' ? (
                  <Text style={[styles.iqama, { color: isNext ? picked(t, t.leaf, t.onLeaf).ink : t.textDim }]}>
                    {tr('iqama.row', { time: formatPrayerTime(iqamaAt(today, times, p, iqama, jumuahTime), locale) })}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}
        {/* Ishraq — no adhan, a time to know. Inserted after Sunrise in the list above. */}
        {eid && eid.inDays === 0 && eidAt ? (
          <View style={[styles.row, { borderColor: t.line }]}>
            <Text style={[styles.name, { color: t.gold }]}>{tr('prayer.eidRow', { eid: tr(`prayer.eid.${eid.kind}`) })}</Text>
            <Text style={[styles.time, { color: t.text }]}>{formatPrayerTime(eidAt, locale)}</Text>
          </View>
        ) : null}
        <Body dim>{tr('prayer.tahajjudNote')}</Body>
        <Body dim>{tr('prayer.note')}</Body>
        {locateError}
        {locateButton}
      </Card>

      <Button label={tr('qibla.title')} icon="compass-outline" variant="ghost" onPress={() => router.push('/qibla')} />

      <Card>
        <CityPicker />
      </Card>

      {/* Your times (2026-11-23): Jumu'ah, Tahajjud, Ishraq, the minutes after
          each adhan to its iqama, and which iqamas get a reminder. */}
      <SectionHeader>{tr('iqama.heading')}</SectionHeader>
      <Card>
        <ReminderRow
          title={tr('iqama.jumuahTime')}
          sub={tr('iqama.jumuahHint')}
          time={parseReminderTime(jumuahTime) ?? null}
          fallback={{ hour: jumuahAt.getHours(), minute: jumuahAt.getMinutes() - (jumuahAt.getMinutes() % 5) }}
          onChange={(next) => void save(PRAYER_JUMUAH_TIME_KEY, next ? formatReminderTime(next) : '')}
        />
        {/* Every time the user sets, in one card (2026-11-23): Tahajjud's row
            sat under the long note in the times card, where he could not find
            it, and the Ishraq minutes read as a stray "20 min". */}
        <ReminderRow
          title={tr('prayer.tahajjudTime')}
          sub={tr('prayer.tahajjudTimeHint')}
          time={parseReminderTime(tahajjudTime) ?? null}
          fallback={{ hour: lastThird.getHours(), minute: lastThird.getMinutes() - (lastThird.getMinutes() % 5) }}
          onChange={(next) => void save(PRAYER_TAHAJJUD_TIME_KEY, next ? formatReminderTime(next) : '')}
        />
        <View style={styles.chips}>
          <Text style={[styles.until, { color: t.textDim }, dir]}>{tr('prayer.ishraqAfter')}</Text>
          {ISHRAQ_CHOICES.map((m) => (
            <Chip
              key={m}
              label={tr('prayer.minutes', { n: m })}
              selected={ishraqMin === m}
              onPress={() => void save(PRAYER_ISHRAQ_KEY, String(m))}
            />
          ))}
        </View>
        <Body dim>{tr('iqama.after')}</Body>
        {ALERT_PRAYERS.map((p) => (
          <Stepper
            key={p}
            label={tr(PRAYER_LABEL[p])}
            value={iqama[p]}
            min={0}
            max={IQAMA_MAX_MIN}
            step={5}
            onChange={(v) => void save(PRAYER_IQAMA_KEY, serializeIqama({ ...iqama, [p]: v }))}
          />
        ))}
        <Body dim>{tr('iqama.remind')}</Body>
        <View style={styles.chips}>
          {ALERT_PRAYERS.map((p) => (
            <Chip
              key={p}
              label={p === 'dhuhr' && friday ? tr('prayer.jumuah') : tr(PRAYER_LABEL[p])}
              selected={remind.includes(p)}
              onPress={() =>
                void save(
                  PRAYER_IQAMA_REMIND_KEY,
                  (remind.includes(p) ? remind.filter((x) => x !== p) : [...remind, p]).join(','),
                )
              }
            />
          ))}
        </View>
      </Card>

      {eid && eidAt ? (
        <Card>
          <Text style={[styles.eidHead, { color: t.gold }, dir]}>
            {eid.inDays === 0
              ? tr('prayer.eidToday', { eid: tr(`prayer.eid.${eid.kind}`), time: formatPrayerTime(eidAt, locale) })
              : tr('prayer.eidIn', { eid: tr(`prayer.eid.${eid.kind}`), count: eid.inDays })}
          </Text>
          <ReminderRow
            title={tr('prayer.eidTime')}
            sub={tr('prayer.eidTimeHint')}
            time={parseReminderTime(eidTime) ?? null}
            fallback={{ hour: eidAt.getHours(), minute: eidAt.getMinutes() - (eidAt.getMinutes() % 5) }}
            onChange={(next) => void save(PRAYER_EID_TIME_KEY, next ? formatReminderTime(next) : '')}
          />
        </Card>
      ) : null}

      <PrayerAlertsCard hasPlace onNeedsPlace={() => undefined} />

      <SectionHeader>{tr('prayer.madhab')}</SectionHeader>
      <View style={styles.chips}>
        {(['hanafi', 'shafi'] as MadhabName[]).map((m) => (
          <Chip
            key={m}
            label={tr(m === 'hanafi' ? 'prayer.hanafi' : 'prayer.shafi')}
            selected={config.madhab === m}
            onPress={() => void save(PRAYER_MADHAB_KEY, m)}
          />
        ))}
      </View>

      <SectionHeader>{tr('prayer.method')}</SectionHeader>
      <View style={styles.chips}>
        {METHODS.map((m) => (
          <Chip
            key={m}
            label={tr(METHOD_LABEL[m])}
            selected={config.method === m}
            onPress={() => void save(PRAYER_METHOD_KEY, m)}
          />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  place: { fontSize: font.lg, fontWeight: '700' },
  coords: { fontSize: font.xs, fontFamily: fonts.mono },
  hijri: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  hijriLatin: { fontSize: font.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
  },
  name: { flex: 1, fontSize: font.md, fontWeight: '600' },
  until: { fontSize: font.sm },
  time: { fontSize: font.md, fontFamily: fonts.mono, fontWeight: '600' },
  times: { alignItems: 'flex-end' },
  iqama: { fontSize: font.xs, fontFamily: fonts.mono },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
  eidHead: { fontSize: font.md, fontWeight: '700' },
});
