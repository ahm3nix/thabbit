import { addDays } from '../dates';
import {
  iqamaAt,
  parseIqama,
  parseIqamaRemind,
  prayerDay,
  serializeIqama,
  tahajjudAt,
  tahajjudFor,
  type PrayerConfig,
} from '../prayer';
import {
  parseAlarmOptions,
  parseModes,
  parseWakeOptions,
  planIqamaReminders,
  planPrayerAlarms,
  serializeModes,
  serializeWakeOptions,
  type AlarmWords,
} from '../prayerAlarms';

const karachi: PrayerConfig = { place: { lat: 24.8607, lng: 67.0011, place: 'Karachi', country: 'PK' }, method: 'karachi', madhab: 'hanafi' };
const words: AlarmWords = {
  title: (k) => `T:${k}`,
  body: (k) => `B:${k}`,
  line: (k) => (k === 'fajr' ? 'الصلاة خير من النوم' : ''),
  dua: (k): Record<string, string> => (k === 'fajr' ? { duaAr: 'الحمد لله' } : {}),
  fixed: { stop: 's', stopSum: 'ss', snooze: 'z', noSnooze: 'nz', wrong: 'w', sumHint: 'h', check: 'c', checkHint: 'ch', up: 'u', duaDone: 'd', close: 'x', channelPrayer: 'cp', channelWake: 'cw' },
};

describe('modes', () => {
  it('carries an old install over: the chosen adhans stay, the rest are off', () => {
    const m = parseModes(undefined, 'fajr,maghrib');
    expect([m.fajr, m.dhuhr, m.maghrib, m.ishraq]).toEqual(['adhan', 'off', 'adhan', 'off']);
    expect(parseModes(undefined, undefined).isha).toBe('adhan');
  });
  it('round-trips, and refuses a mode a prayer cannot have', () => {
    const m = parseModes('fajr=alarm,ishraq=remind,eid=adhan', undefined);
    expect(m.fajr).toBe('alarm');
    expect(m.ishraq).toBe('remind');
    expect(m.eid).toBe('off'); // no adhan for Eid
    expect(parseModes(serializeModes(m), undefined)).toEqual(m);
  });
  it('plays through silent and vibrates by default, at the phone\'s own volume', () => {
    expect(parseAlarmOptions(() => undefined)).toEqual({ throughSilent: true, vibrate: true, volume: null });
    expect(parseAlarmOptions((k) => (k === 'alarm_volume' ? '75' : undefined)).volume).toBe(75);
    expect(parseAlarmOptions((k) => (k === 'alarm_volume' ? '33' : undefined)).volume).toBe(null);
    expect(parseAlarmOptions((k) => (k === 'alarm_vibrate' ? 'off' : undefined)).vibrate).toBe(false);
  });
  it('gives each prayer its own wake options, the old global switches as the default', () => {
    const old = parseWakeOptions((k) => (k === 'alarm_sum' ? 'off' : undefined));
    expect(old.fajr).toEqual({ snooze: true, sum: false, check: true });
    const opts = parseWakeOptions((k) => (k === 'alarm_opts' ? 'fajr=snooze+sum+check,isha=snooze,asr=' : undefined));
    expect(opts.fajr).toEqual({ snooze: true, sum: true, check: true });
    expect(opts.isha).toEqual({ snooze: true, sum: false, check: false });
    expect(opts.asr).toEqual({ snooze: false, sum: false, check: false });
    expect(opts.dhuhr).toEqual({ snooze: true, sum: true, check: true });
    expect(parseWakeOptions((k) => (k === 'alarm_opts' ? serializeWakeOptions(opts) : undefined))).toEqual(opts);
  });
});

describe('planPrayerAlarms', () => {
  const day = '2026-09-27';
  const t = prayerDay(karachi, day);
  const base = { config: karachi, today: day, ishraqMinutes: 20, hijriOffset: 0, eidTime: undefined, words, options: parseAlarmOptions(() => undefined), wake: parseWakeOptions(() => undefined) } as const;

  it('makes Fajr a full alarm and the others adhans, from now on', () => {
    const modes = parseModes('fajr=alarm', undefined);
    const plan = planPrayerAlarms({ ...base, modes, now: new Date(t.fajr.getTime() - 60_000), days: 1 });
    expect(plan.map((e) => `${e.id}:${e.kind}`)).toEqual([
      'pa:fajr@2026-09-27:alarm',
      'pa:dhuhr@2026-09-27:adhan',
      'pa:asr@2026-09-27:adhan',
      'pa:maghrib@2026-09-27:adhan',
      'pa:isha@2026-09-27:adhan',
    ]);
    expect(plan[0].words.line).toBe('الصلاة خير من النوم');
    expect(plan[0]).toMatchObject({ vibrate: true, volume: null, snooze: true });
    expect(plan[1].words.line).toBe('');
  });

  it('never rings the adhan for Ishraq, even as an alarm', () => {
    const modes = parseModes('fajr=off,dhuhr=off,asr=off,maghrib=off,isha=off,ishraq=alarm', undefined);
    const plan = planPrayerAlarms({ ...base, modes, now: new Date(t.fajr.getTime()), days: 1 });
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ kind: 'alarm', sound: 'taahud_chime' });
    expect(plan[0].at - t.sunrise.getTime()).toBe(20 * 60_000);
  });

  it('carries each prayer\'s own wake options', () => {
    const modes = parseModes('fajr=alarm,isha=alarm', undefined);
    const wake = parseWakeOptions((k) => (k === 'alarm_opts' ? 'fajr=snooze+sum,isha=' : undefined));
    const plan = planPrayerAlarms({ ...base, modes, wake, now: new Date(t.fajr.getTime() - 60_000), days: 1 });
    expect(plan[0]).toMatchObject({ id: 'pa:fajr@2026-09-27', snooze: true, sum: true, check: false });
    expect(plan[4]).toMatchObject({ id: 'pa:isha@2026-09-27', snooze: false, sum: false, check: false });
  });

  it('leaves out what has passed', () => {
    const plan = planPrayerAlarms({ ...base, modes: parseModes(undefined, undefined), now: new Date(t.isha.getTime() + 1), days: 1 });
    expect(plan).toEqual([]);
  });

  it('puts Tahajjud at the start of the night\'s last third, off unless chosen; its alarm rings the adhan', () => {
    expect(parseModes(undefined, undefined).tahajjud).toBe('off');
    const next = prayerDay(karachi, addDays(day, 1));
    const at = tahajjudAt(t, next);
    const night = next.fajr.getTime() - t.maghrib.getTime();
    expect(at.getTime() - t.maghrib.getTime()).toBe((night * 2) / 3);
    expect(at > t.isha && at < next.fajr).toBe(true);

    const modes = parseModes('fajr=off,dhuhr=off,asr=off,maghrib=off,isha=off,tahajjud=alarm', undefined);
    const plan = planPrayerAlarms({ ...base, modes, now: new Date(t.isha.getTime()), days: 1 });
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ id: 'pa:tahajjud@2026-09-27', kind: 'alarm', sound: 'adhan', at: at.getTime() });
  });

  it('rings Tahajjud at the user\'s own time, in the small hours or the evening of the same night', () => {
    const next = prayerDay(karachi, addDays(day, 1));
    const small = tahajjudAt(t, next, '03:15');
    expect([small.getDate(), small.getHours(), small.getMinutes()]).toEqual([next.fajr.getDate(), 3, 15]);
    const evening = tahajjudAt(t, next, '23:30');
    expect([evening.getDate(), evening.getHours(), evening.getMinutes()]).toEqual([t.maghrib.getDate(), 23, 30]);
    expect(tahajjudAt(t, next, '').getTime()).toBe(tahajjudAt(t, next).getTime());

    const modes = parseModes('fajr=off,dhuhr=off,asr=off,maghrib=off,isha=off,tahajjud=remind', undefined);
    const plan = planPrayerAlarms({ ...base, modes, tahajjudTime: '03:15', now: new Date(t.isha.getTime()), days: 1 });
    expect(plan[0]).toMatchObject({ id: 'pa:tahajjud@2026-09-27', at: small.getTime() });
  });

  it('shows the night still under way before Fajr, and tonight\'s after it', () => {
    const before = new Date(t.fajr.getTime() - 60_000);
    expect(tahajjudFor(karachi, day, before).getTime()).toBe(tahajjudAt(prayerDay(karachi, addDays(day, -1)), t).getTime());
    const after = new Date(t.dhuhr.getTime());
    expect(tahajjudFor(karachi, day, after).getTime()).toBe(tahajjudAt(t, prayerDay(karachi, addDays(day, 1))).getTime());
  });
});

describe('Tahajjud adhan', () => {
  it('rings the adhan for Tahajjud when chosen, and the soft tone as a reminder', () => {
    const day = '2026-09-27';
    const t = prayerDay(karachi, day);
    const base = { config: karachi, today: day, ishraqMinutes: 20, hijriOffset: 0, eidTime: undefined, words, options: parseAlarmOptions(() => undefined), wake: parseWakeOptions(() => undefined), now: new Date(t.isha.getTime()), days: 1 } as const;
    const off = 'fajr=off,dhuhr=off,asr=off,maghrib=off,isha=off';
    const adhan = planPrayerAlarms({ ...base, modes: parseModes(`${off},tahajjud=adhan`, undefined) });
    expect(adhan[0]).toMatchObject({ kind: 'adhan', sound: 'adhan' });
    const remind = planPrayerAlarms({ ...base, modes: parseModes(`${off},tahajjud=remind`, undefined) });
    expect(remind[0]).toMatchObject({ kind: 'soft', sound: 'taahud_chime' });
    // Ishraq still has no adhan, even as an alarm.
    const ishraq = planPrayerAlarms({ ...base, now: new Date(t.fajr.getTime()), modes: parseModes(`${off},ishraq=alarm`, undefined) });
    expect(ishraq[0]).toMatchObject({ kind: 'alarm', sound: 'taahud_chime' });
  });
});

describe('iqama', () => {
  const day = '2026-09-27'; // a Sunday
  const friday = '2026-09-25';
  const t = prayerDay(karachi, day);

  it('defaults, round-trips, and refuses nonsense', () => {
    const q = parseIqama(undefined);
    expect([q.fajr, q.dhuhr, q.asr, q.maghrib, q.isha]).toEqual([20, 15, 15, 5, 10]);
    const r = parseIqama('fajr=30,isha=-1,asr=x,maghrib=91,dhuhr=0');
    expect([r.fajr, r.dhuhr, r.asr, r.maghrib, r.isha]).toEqual([30, 0, 15, 5, 10]);
    expect(parseIqama(serializeIqama(r))).toEqual(r);
    expect(parseIqamaRemind(undefined)).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
    expect(parseIqamaRemind('')).toEqual([]);
    expect(parseIqamaRemind('isha,fajr')).toEqual(['fajr', 'isha']);
  });

  it('is the adhan plus its minutes, and Jumu\'ah only on a Friday', () => {
    const q = parseIqama(undefined);
    expect(iqamaAt(day, t, 'fajr', q, undefined).getTime()).toBe(t.fajr.getTime() + 20 * 60_000);
    expect(iqamaAt(day, t, 'dhuhr', q, '13:15').getTime()).toBe(t.dhuhr.getTime() + 15 * 60_000);
    const f = prayerDay(karachi, friday);
    const j = iqamaAt(friday, f, 'dhuhr', q, '13:15');
    expect([j.getDate(), j.getHours(), j.getMinutes()]).toEqual([25, 13, 15]);
    expect(iqamaAt(friday, f, 'dhuhr', q, '').getTime()).toBe(f.dhuhr.getTime() + 15 * 60_000);
  });

  it('drops a reminder that would ring with or before its own adhan, unless that adhan is off', () => {
    const base = {
      config: karachi,
      today: day,
      now: new Date(t.fajr.getTime() - 60_000),
      iqama: parseIqama('maghrib=0,isha=10'),
      jumuah: undefined,
      remind: ['maghrib', 'isha'] as const,
      options: parseAlarmOptions(() => undefined),
      title: (p: string) => p,
      body: () => 'b',
      fixed: words.fixed,
      days: 1,
    };
    const ringing = planIqamaReminders({ ...base, adhanRings: ['maghrib', 'isha'] });
    expect(ringing.map((e) => e.id)).toEqual(['iq:isha@2026-09-27']);
    const silent = planIqamaReminders({ ...base, adhanRings: ['isha'] });
    expect(silent.map((e) => e.id)).toEqual(['iq:maghrib@2026-09-27', 'iq:isha@2026-09-27']);
  });

  it('calls each chosen iqama at its own minute, still to come', () => {
    const plan = planIqamaReminders({
      config: karachi,
      today: day,
      now: new Date(t.dhuhr.getTime()),
      iqama: parseIqama(undefined),
      jumuah: undefined,
      remind: ['fajr', 'dhuhr', 'isha'],
      options: parseAlarmOptions(() => undefined),
      title: (p, jumuah) => `${jumuah ? 'jumuah' : p} iqama`,
      body: () => 'b',
      fixed: words.fixed,
      days: 1,
    });
    expect(plan.map((e) => e.id)).toEqual(['iq:dhuhr@2026-09-27', 'iq:isha@2026-09-27']);
    expect(plan[0]).toMatchObject({ kind: 'soft', sound: 'iqama', title: 'dhuhr iqama', at: t.dhuhr.getTime() + 15 * 60_000 });
  });
});
