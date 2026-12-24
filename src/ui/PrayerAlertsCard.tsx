import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import {
  alarmStatus,
  alarmsAvailable,
  firedAlarms,
  openAlarmSetting,
  queuedAlarms,
  testAlarm,
  type AlarmSetting,
  type AlarmStatus,
  type FiredAlarm,
  type QueuedAlarm,
} from '../../modules/taahud-alarm';

import { alarmWords } from '@/db/prayerAlarms';
import { syncRemindersFromDb } from '@/db/reminders';
import { putSetting, useSettings } from '@/db/settings';
import { hapticSelect } from '@/lib/haptics';
import { localeTag, type Key } from '@/lib/i18n';
import { APP_SCHEME } from '@/mushaf/edition';
import { formatPrayerTime, PRAYER_ALERT_KEY, PRAYER_ALERT_WHICH_KEY } from '@/lib/prayer';
import {
  ADHAN_SILENT_KEY,
  ALARM_OPTS_KEY,
  ALARM_VIBRATE_KEY,
  ALARM_VOLUME_KEY,
  MODE_KEYS,
  MODES_FOR,
  NO_ADHAN,
  parseAlarmOptions,
  parseModes,
  parseWakeOptions,
  PRAYER_MODE_KEY,
  serializeModes,
  serializeWakeOptions,
  VOLUME_CHOICES,
  type AlertKey,
  type AlertMode,
  type WakeOptions,
} from '@/lib/prayerAlarms';
import { ensurePermission } from '@/lib/reminders';
import { useLang, useT, useTextDir } from '@/state/langPrefs';
import { font, radius, space, useTheme } from '@/theme';
import { Text } from '@/ui/AppText';
import { Body, Button, Card, Chip, Label, SectionHeader, SwitchRow } from '@/ui/kit';
import { AdhanPrayerChips } from '@/ui/PrayerCard';

/**
 * What each mode is called. The alarm is named for what it does — the adhan
 * that waits to be stopped — because "Alarm" beside "Adhan" read as two
 * different sounds, and it was the same adhan both times. Ishraq and Eid have
 * no adhan, so theirs is the reminder tone with the same snooze.
 */
function modeLabel(k: AlertKey, m: AlertMode): Key {
  if (m === 'alarm') return NO_ADHAN.includes(k) ? 'alarm.modeRemindSnooze' : 'alarm.modeAdhanSnooze';
  return m === 'off' ? 'alarm.modeOff' : m === 'adhan' ? 'alarm.modeAdhan' : 'alarm.modeRemind';
}

function nameOf(k: AlertKey): Key {
  return k === 'eid' ? 'alarm.eidName' : (`prayer.${k}` as Key);
}

/**
 * Every prayer's alert in one place — on the Prayer screen and in Settings →
 * Reminders, the same card in both.
 *
 * Asked for on 2026-10-16: each prayer Off, Adhan or Alarm; the alarm's three
 * switches in any combination; the adhan through silent mode. Under them, what
 * the phone allows and what is really queued, read back from Android: "the
 * adhan sometimes doesn't come" could never be answered on the phone before.
 */
export function PrayerAlertsCard({ hasPlace, onNeedsPlace }: { hasPlace: boolean; onNeedsPlace: () => void }) {
  const t = useTheme();
  const tr = useT();
  const lang = useLang();
  const dir = useTextDir();
  const settings = useSettings();
  const get = (k: string) => settings.get(k);
  const on = get(PRAYER_ALERT_KEY) === 'on';
  const modes = parseModes(get(PRAYER_MODE_KEY), get(PRAYER_ALERT_WHICH_KEY));
  const options = parseAlarmOptions(get);
  const wake = parseWakeOptions(get);
  const anyAlarm = MODE_KEYS.some((k) => modes[k] === 'alarm');

  const [status, setStatus] = useState<AlarmStatus | null>(null);
  const [queued, setQueued] = useState<QueuedAlarm[]>([]);
  const [fired, setFired] = useState<FiredAlarm[]>([]);
  const [tested, setTested] = useState(false);

  const refresh = useCallback(() => {
    void alarmStatus().then(setStatus);
    void queuedAlarms().then(setQueued);
    void firedAlarms().then(setFired);
  }, []);
  useFocusEffect(refresh);
  // Coming back from an Android settings page is not a focus change, so the rows would stay red.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  async function save(key: string, value: string) {
    hapticSelect();
    await putSetting(key, value);
    await syncRemindersFromDb();
    refresh();
  }

  async function setOn(next: boolean) {
    if (next && !(await ensurePermission())) return;
    await save(PRAYER_ALERT_KEY, next ? 'on' : '');
  }

  async function test(kind: 'alarm' | 'adhan') {
    hapticSelect();
    const w = alarmWords();
    await testAlarm({
      id: 'test',
      at: Date.now(),
      kind,
      sound: 'adhan',
      title: w.title('fajr'),
      body: w.body('fajr'),
      url: `${APP_SCHEME}://prayer`,
      ...options,
      ...wake.fajr,
      words: { ...w.fixed, line: kind === 'alarm' ? w.line('fajr') : '', ...(kind === 'alarm' ? w.dua('fajr') : {}) },
    });
    setTested(true);
  }

  const fix = (which: AlarmSetting) => () => {
    hapticSelect();
    void openAlarmSetting(which);
  };
  const locale = localeTag(lang);
  const time = (ms: number) => formatPrayerTime(new Date(ms), locale);
  const keyOfId = (id: string) => /^(?:test|snooze|check)?:?pa:([a-z]+)@/.exec(id)?.[1] ?? /pa:([a-z]+)@/.exec(id)?.[1];
  const label = (id: string) => {
    // An iqama reminder (`iq:asr@day`), named as its own row, e.g. "Asr iqama".
    const iq = /iq:([a-z]+)@/.exec(id)?.[1] as AlertKey | undefined;
    if (iq && MODE_KEYS.includes(iq)) return tr('iqama.lastRang', { name: tr(nameOf(iq)) });
    const k = keyOfId(id) as AlertKey | undefined;
    return k && MODE_KEYS.includes(k) ? tr(nameOf(k)) : id.startsWith('test') ? tr('alarm.testAlarm') : '—';
  };

  return (
    <Card>
      <SwitchRow label={tr('prayer.alerts')} hint={tr('prayer.alertsHint')} value={on} onValueChange={(v) => void setOn(v)} />
      {!hasPlace ? (
        <>
          <Body>{tr('reminder.adhanNeedsPlace')}</Body>
          <Button label={tr('reminder.adhanPlace')} icon="locate-outline" onPress={onNeedsPlace} />
        </>
      ) : null}

      {on && !alarmsAvailable ? <AdhanPrayerChips /> : null}

      {on && alarmsAvailable ? (
        <>
          <Body dim>{tr('alarm.modesHint')}</Body>
          {MODE_KEYS.map((k) => (
            <View key={k} style={[styles.modeRow, { borderColor: t.line }]}>
              <Text style={[styles.modeName, { color: t.text }, dir]}>{tr(nameOf(k))}</Text>
              <View style={[styles.seg, { borderColor: t.line }]}>
                {MODES_FOR[k].map((m) => {
                  const picked = modes[k] === m;
                  return (
                    <Pressable
                      key={m}
                      accessibilityRole="button"
                      accessibilityState={{ selected: picked }}
                      onPress={() => void save(PRAYER_MODE_KEY, serializeModes({ ...modes, [k]: m }))}
                      style={[styles.segItem, picked && { backgroundColor: m === 'alarm' ? t.gold : t.leaf }]}>
                      <Text
                        numberOfLines={1}
                        style={[styles.segText, { color: picked ? (m === 'alarm' ? t.onGold : t.onLeaf) : t.textDim }]}>
                        {tr(modeLabel(k, m))}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {/* This prayer's own wake options, right under the choice that
                  brings them — not one set for every alarm at the foot. */}
              {modes[k] === 'alarm' ? (
                <View style={[styles.wake, { borderColor: t.gold }]}>
                  <Label>{tr('alarm.wakeHint')}</Label>
                  {(
                    [
                      ['snooze', 'alarm.optSnooze', 'alarm.optSnoozeHint'],
                      ['sum', 'alarm.optSum', 'alarm.optSumHint'],
                      ['check', 'alarm.optCheck', 'alarm.optCheckHint'],
                    ] as const
                  ).map(([w, label, hint]) => (
                    <SwitchRow
                      key={w}
                      label={tr(label)}
                      hint={tr(hint)}
                      value={wake[k][w]}
                      onValueChange={(v) => {
                        const next: Record<AlertKey, WakeOptions> = { ...wake, [k]: { ...wake[k], [w]: v } };
                        void save(ALARM_OPTS_KEY, serializeWakeOptions(next));
                      }}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          ))}

          <SectionHeader>{tr('alarm.soundHead')}</SectionHeader>
          <Label tone={t.text}>{tr('alarm.volume')}</Label>
          <View style={styles.chips}>
            {VOLUME_CHOICES.map((v) => (
              <Chip
                key={v ?? 'phone'}
                label={v === null ? tr('alarm.volumePhone') : tr('alarm.volumePct', { n: v })}
                selected={options.volume === v}
                onPress={() => void save(ALARM_VOLUME_KEY, v === null ? '' : String(v))}
              />
            ))}
          </View>
          <Body dim>{tr('alarm.volumeHint')}</Body>
          <SwitchRow label={tr('alarm.optVibrate')} hint={tr('alarm.optVibrateHint')} value={options.vibrate} onValueChange={(v) => void save(ALARM_VIBRATE_KEY, v ? 'on' : 'off')} />
          <SwitchRow label={tr('alarm.optSilent')} hint={tr('alarm.optSilentHint')} value={options.throughSilent} onValueChange={(v) => void save(ADHAN_SILENT_KEY, v ? 'on' : 'off')} />

          <View style={styles.tests}>
            {anyAlarm ? <Button label={tr('alarm.testAlarm')} icon="alarm-outline" onPress={() => void test('alarm')} /> : null}
            <Button label={tr('alarm.testAdhan')} icon="volume-high-outline" variant="ghost" onPress={() => void test('adhan')} />
          </View>
          {tested ? <Body dim>{tr('alarm.testSent')}</Body> : null}

          {/* What the phone allows, and what is really queued. */}
          <SectionHeader>{tr('alarm.setupHead')}</SectionHeader>
          {status ? (
            <View style={styles.diag}>
              <Line label={tr('alarm.stNotifications')} ok={status.notifications} onFix={fix('notifications')} />
              <Line label={tr('alarm.stExact')} ok={status.exact} onFix={fix('exact')} />
              {anyAlarm ? <Line label={tr('alarm.stFullScreen')} ok={status.fullScreen} onFix={fix('fullScreen')} /> : null}
              {anyAlarm && status.overlay !== undefined ? (
                <Line label={tr('alarm.stOverlay')} ok={status.overlay} onFix={fix('overlay')} />
              ) : null}
              {anyAlarm && status.channelOk !== undefined ? (
                <Line label={tr('alarm.stChannel')} ok={status.channelOk} onFix={fix('channel')} />
              ) : null}
              <Line label={tr('alarm.stBattery')} ok={status.battery} onFix={fix('battery')} />
              {status.alarmVolume === 0 && options.throughSilent ? (
                <Text style={[styles.diagText, { color: t.ember }, dir]}>{`${tr('alarm.stVolume')} · ${tr('alarm.stMuted')}`}</Text>
              ) : null}
            </View>
          ) : null}
          {queued.length ? (
            <Text style={[styles.diagText, { color: t.text }, dir]}>
              {tr('alarm.next', { name: label(queued[0].id), time: time(queued[0].at) })}
            </Text>
          ) : (
            <Text style={[styles.diagText, { color: t.ember }, dir]}>{tr('alarm.none')}</Text>
          )}
          {fired.length ? (
            <Text style={[styles.diagText, { color: t.textDim }, dir]}>
              {tr('alarm.lastRang', {
                list: fired
                  .slice(0, 3)
                  .map((f) => `${label(f.id)} ${time(f.firedAt)}${f.played ? ' ✓' : ' ✕'}`)
                  .join(' · '),
              })}
            </Text>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function Line({ label, ok, onFix }: { label: string; ok: boolean; onFix: () => void }) {
  const t = useTheme();
  const tr = useT();
  const dir = useTextDir();
  return (
    <Pressable accessibilityRole="button" disabled={ok} onPress={onFix}>
      <Text style={[styles.diagText, { color: ok ? t.text : t.ember }, dir]}>
        {`${label} · `}
        <Text style={{ color: ok ? t.leaf : t.ember, fontWeight: '700' }}>{ok ? tr('alarm.stOk') : tr('alarm.stBad')}</Text>
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The name above a full-width control: three choices, one of them two words,
  // do not fit beside a prayer's name on a phone.
  modeRow: { gap: space.sm, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  modeName: { fontSize: font.md, fontWeight: '600' },
  seg: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, overflow: 'hidden' },
  segItem: { flex: 1, alignItems: 'center', paddingHorizontal: space.xs, paddingVertical: 8 },
  segText: { fontSize: font.xs, fontWeight: '700' },
  wake: { gap: space.sm, borderLeftWidth: 2, paddingLeft: space.md, marginLeft: space.xs, marginBottom: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tests: { gap: space.sm },
  diag: { gap: 4 },
  diagText: { fontSize: font.sm },
});
