import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { locateForPrayer, prayerConfigFrom, type LocateResult } from '@/db/prayer';
import { syncRemindersFromDb } from '@/db/reminders';
import { putSetting, useSettings } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import { localeTag, type Key } from '@/lib/i18n';
import { HIJRI_OFFSET_KEY, parseHijriOffset } from '@/lib/hijri';
import {
  ALERT_PRAYERS,
  eidPrayerAt,
  eidSoon,
  formatPrayerTime,
  highlightPrayer,
  ishraqAt,
  tahajjudFor,
  parseIshraqMinutes,
  PRAYER_EID_TIME_KEY,
  PRAYER_TAHAJJUD_TIME_KEY,
  iqamaAt,
  isFriday,
  parseIqama,
  PRAYER_IQAMA_KEY,
  PRAYER_JUMUAH_TIME_KEY,
  PRAYER_ISHRAQ_KEY,
  nextPrayer,
  parseAlertPrayers,
  PRAYER_ALERT_WHICH_KEY,
  prayerDay,
  serializeAlertPrayers,
  toggleAlertPrayer,
  type PrayerName,
} from '@/lib/prayer';
import { useToday } from '@/state/devClock';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, fonts, picked, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Body, Button, Card, Chip, SectionHeader } from '@/ui/kit';

export const PRAYER_LABEL: Record<PrayerName, Key> = {
  fajr: 'prayer.fajr',
  sunrise: 'prayer.sunrise',
  dhuhr: 'prayer.dhuhr',
  asr: 'prayer.asr',
  maghrib: 'prayer.maghrib',
  isha: 'prayer.isha',
};

/**
 * The five prayers as chips: which ones the adhan rings for.
 *
 * Shown under the adhan switch wherever that switch is — the Prayer screen and
 * Settings → Reminders — and only while it is on. One always stays chosen; see
 * `toggleAlertPrayer`. Each tap re-syncs, so "Next adhan" follows.
 */
export function AdhanPrayerChips() {
  const tr = useT();
  const settings = useSettings();
  const chosen = parseAlertPrayers(settings.get(PRAYER_ALERT_WHICH_KEY));
  async function toggle(prayer: PrayerName) {
    const next = toggleAlertPrayer(chosen, prayer);
    if (next.length === chosen.length && next.every((p, i) => p === chosen[i])) return;
    hapticSelect();
    await putSetting(PRAYER_ALERT_WHICH_KEY, serializeAlertPrayers(next));
    await syncRemindersFromDb();
  }
  return (
    <View style={styles.alertChips}>
      {ALERT_PRAYERS.map((p) => (
        <Chip key={p} label={tr(PRAYER_LABEL[p])} selected={chosen.includes(p)} onPress={() => void toggle(p)} />
      ))}
    </View>
  );
}

/** The clock, a minute at a time — enough for a countdown in minutes. */
export function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function untilText(tr: ReturnType<typeof useT>, ms: number): string {
  const mins = Math.max(0, Math.ceil(ms / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return tr('prayer.in', { time: h > 0 ? tr('prayer.hm', { h, m }) : tr('prayer.m', { m }) });
}

/** Asks for the location, and re-queues the alerts once there is one. */
export function useLocate(): { busy: boolean; result: LocateResult | null; locate: () => Promise<void> } {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LocateResult | null>(null);
  return {
    busy,
    result,
    locate: async () => {
      setBusy(true);
      const r = await locateForPrayer();
      setBusy(false);
      setResult(r);
      if (r === 'ok') void syncRemindersFromDb();
    },
  };
}

/**
 * Today's prayer times, on Today: the next one large, with how long until it,
 * and the five in a row beneath. Before a location is set it offers to take
 * one — nothing is located until that button is pressed.
 */
/**
 * "Next: Asr · in 1h 12m" — the one line of the prayer card that rides in
 * Today's header, on the sky. Nothing at all until a place is set: the card
 * further down is where that is asked for.
 */
export function NextPrayerChip() {
  const t = useTheme();
  const tr = useT();
  const settings = useSettings();
  const today = useToday();
  const now = useMinute();
  const router = useRouter();
  const config = prayerConfigFrom((k) => settings.get(k));
  if (!config) return null;
  const next = nextPrayer(config, today, now);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/prayer')}
      style={({ pressed }) => [
        styles.chip,
        { borderColor: `${t.sky.gold}73`, backgroundColor: `${t.sky.surface}8C` },
        pressed && styles.pressed,
      ]}>
      <View style={[styles.chipDot, { backgroundColor: t.sky.leaf, boxShadow: t.dark ? undefined : `0px 0px 8px ${t.sky.leaf}` }]} />
      <Text style={[styles.chipText, { color: t.sky.text }]} numberOfLines={1}>
        {/* Sunrise is the next thing to happen between Fajr and Dhuhr, but it is
            not a prayer, so it is named rather than announced as "Next". */}
        <Text style={{ color: t.sky.gold }}>
          {next.name === 'sunrise' ? tr(PRAYER_LABEL.sunrise) : tr('prayer.next', { name: tr(PRAYER_LABEL[next.name]) })}
        </Text>
        {` · ${untilText(tr, next.at.getTime() - now.getTime())}`}
      </Text>
    </Pressable>
  );
}

export function PrayerCard() {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const router = useRouter();
  const settings = useSettings();
  const today = useToday();
  const now = useMinute();
  const { busy, result, locate } = useLocate();
  const config = prayerConfigFrom((k) => settings.get(k));

  if (!config) {
    return (
      <>
        <SectionHeader>{tr('nav.prayer')}</SectionHeader>
        <Card>
          <Body dim>{tr('prayer.intro')}</Body>
          {result === 'denied' ? <Body>{tr('prayer.denied')}</Body> : null}
          {result === 'off' ? <Body>{tr('prayer.off')}</Body> : null}
          {result === 'failed' ? <Body>{tr('prayer.failed')}</Body> : null}
          <Button
            label={busy ? tr('prayer.locating') : tr('prayer.setLocation')}
            icon="locate-outline"
            disabled={busy}
            onPress={() => void locate()}
          />
          <Button label={tr('prayer.enterCity')} icon="search-outline" variant="ghost" onPress={() => router.push('/prayer')} />
        </Card>
      </>
    );
  }

  const locale = localeTag(lang);
  const mark = picked(t, t.leaf, t.onLeaf);
  const times = prayerDay(config, today);
  const next = nextPrayer(config, today, now);
  const lit = highlightPrayer(config, today, now);
  const ishraqMin = parseIshraqMinutes(settings.get(PRAYER_ISHRAQ_KEY));
  const eid = eidSoon(today, parseHijriOffset(settings.get(HIJRI_OFFSET_KEY)));
  const short = (d: Date) => formatPrayerTime(d, locale).replace(/\s?[AaPp]\.?[Mm]\.?$/, '');
  const iqama = parseIqama(settings.get(PRAYER_IQAMA_KEY));
  const jumuahTime = settings.get(PRAYER_JUMUAH_TIME_KEY);
  const friday = isFriday(today);

  return (
    <>
      <SectionHeader>{tr('nav.prayer')}</SectionHeader>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/prayer')}
        style={({ pressed }) => pressed && styles.pressed}>
        <Card>
          <View style={styles.head}>
            <Ionicons name="time-outline" size={22} color={t.leaf} />
            <View style={styles.flex}>
              <Text style={[styles.next, { color: t.text }, dir]}>
                {`${next.name === 'sunrise' ? tr(PRAYER_LABEL.sunrise) : tr('prayer.next', { name: tr(PRAYER_LABEL[next.name]) })} · ${formatPrayerTime(next.at, locale)}`}
              </Text>
              <Text style={[styles.sub, { color: t.textDim }, dir]}>
                {`${untilText(tr, next.at.getTime() - now.getTime())} · ${config.place.place || tr('prayer.here')}`}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={t.textDim} />
          </View>
          <View style={styles.row}>
            {ALERT_PRAYERS.map((p) => {
              // The next prayer is filled; the one in progress keeps an outline.
              // See `highlightPrayer`.
              const on = p === lit.filled;
              const now = p === lit.current && !on;
              return (
                <View
                  key={p}
                  style={[
                    styles.cell,
                    on && { backgroundColor: mark.fill },
                    { borderColor: on || now ? t.leaf : t.line, borderWidth: now ? 1.5 : StyleSheet.hairlineWidth },
                  ]}>
                  <Text style={[styles.cellName, { color: on ? mark.ink : t.textDim }]} numberOfLines={1}>
                    {p === 'dhuhr' && friday ? tr('prayer.jumuah') : tr(PRAYER_LABEL[p])}
                  </Text>
                  <Text style={[styles.cellTime, { color: on ? mark.ink : t.text }]} numberOfLines={1}>
                    {formatPrayerTime(times[p], locale).replace(/\s?[AaPp]\.?[Mm]\.?$/, '')}
                  </Text>
                  {/* The iqama under the adhan, small (2026-11-23). */}
                  <Text style={[styles.cellIqama, { color: on ? mark.ink : t.textDim }]} numberOfLines={1}>
                    {short(iqamaAt(today, times, p, iqama, jumuahTime))}
                  </Text>
                </View>
              );
            })}
          </View>
          {/* Sunrise and Ishraq under the five; on and before an Eid, its prayer. */}
          <Text style={[styles.extra, { color: t.textDim }, dir]}>
            {tr('prayer.sunriseIshraq', { sunrise: short(times.sunrise), ishraq: short(ishraqAt(times, ishraqMin)) })}
          </Text>
          {/* Tonight's last third — asked for on 2026-10-16. */}
          <Text style={[styles.extra, { color: t.textDim }, dir]}>
            {tr('prayer.tahajjudLine', { time: formatPrayerTime(tahajjudFor(config, today, now, settings.get(PRAYER_TAHAJJUD_TIME_KEY)), locale) })}
          </Text>
          {eid ? (
            <Text style={[styles.extra, { color: t.gold }, dir]}>
              {eid.inDays === 0
                ? tr('prayer.eidToday', {
                    eid: tr(`prayer.eid.${eid.kind}`),
                    time: formatPrayerTime(eidPrayerAt(today, times, settings.get(PRAYER_EID_TIME_KEY), ishraqMin), locale),
                  })
                : tr('prayer.eidIn', { eid: tr(`prayer.eid.${eid.kind}`), count: eid.inDays })}
            </Text>
          ) : null}
        </Card>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  alertChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  next: { fontSize: font.md, fontWeight: '700' },
  sub: { fontSize: font.sm },
  row: { flexDirection: 'row', gap: space.xs },
  cell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  cellName: { fontSize: font.xs, fontWeight: '600' },
  cellIqama: { fontSize: font.xs, fontFamily: fonts.mono },
  cellTime: { fontSize: font.sm, fontFamily: fonts.mono },
  extra: { fontSize: font.sm, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.7 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.md,
    paddingVertical: 6,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  chipDot: { width: 7, height: 7, borderRadius: 4 },
  chipText: { fontSize: font.sm, fontWeight: '600' },
});
