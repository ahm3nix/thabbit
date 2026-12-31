import {
  defaultMadhab,
  defaultMethod,
  highlightPrayer,
  nextPrayer,
  parseAlertPrayers,
  parsePlace,
  planPrayerAlerts,
  serializeAlertPrayers,
  toggleAlertPrayer,
  prayerDay,
  coarsePlace,
  serializePlace,
  type PrayerConfig,
} from '../prayer';

const karachi: PrayerConfig = {
  place: { lat: 24.8607, lng: 67.0011, place: 'Karachi', country: 'PK' },
  method: 'karachi',
  madhab: 'hanafi',
};

// Karachi is UTC+5 all year; the suite runs in whatever zone the machine has, so
// times are compared in UTC.
const utc = (d: Date) => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;

describe('prayer times', () => {
  it('round-trips a place, rounded to two decimals', () => {
    const p = parsePlace(serializePlace(karachi.place));
    expect(p).toEqual({ ...karachi.place, lat: 24.86, lng: 67 });
    expect(parsePlace('garbage')).toBeNull();
    expect(parsePlace('95,10|x|y')).toBeNull();
    expect(parsePlace(undefined)).toBeNull();
  });

  it('defaults by country', () => {
    expect(defaultMethod('PK')).toBe('karachi');
    expect(defaultMadhab('PK')).toBe('hanafi');
    expect(defaultMethod('SA')).toBe('ummAlQura');
    expect(defaultMadhab('SA')).toBe('shafi');
    expect(defaultMethod('')).toBe('mwl');
  });

  it('puts the day in order, with Hanafi asr later than Shafi', () => {
    const d = prayerDay(karachi, '2026-09-27');
    const order = [d.fajr, d.sunrise, d.dhuhr, d.asr, d.maghrib, d.isha].map((x) => x.getTime());
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const shafi = prayerDay({ ...karachi, madhab: 'shafi' }, '2026-09-27');
    expect(d.asr.getTime()).toBeGreaterThan(shafi.asr.getTime());
    // Karachi late September: dhuhr a little after 12:20 local, i.e. ~07:2x UTC.
    expect(utc(d.dhuhr) >= '07:15' && utc(d.dhuhr) <= '07:30').toBe(true);
  });

  it('names the next prayer, rolling over to tomorrow after isha', () => {
    const d = prayerDay(karachi, '2026-09-27');
    const afterIsha = new Date(d.isha.getTime() + 60_000);
    expect(nextPrayer(karachi, '2026-09-27', afterIsha).name).toBe('fajr');
    expect(nextPrayer(karachi, '2026-09-27', new Date(d.dhuhr.getTime() - 60_000)).name).toBe('dhuhr');
  });

  it('plans five alerts a day and none in the past', () => {
    const d = prayerDay(karachi, '2026-09-27');
    const plan = planPrayerAlerts(karachi, '2026-09-27', new Date(d.asr.getTime() + 1), 2);
    expect(plan.map((p) => p.prayer)).toEqual(['maghrib', 'isha', 'fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
    expect(new Set(plan.map((p) => p.identifier)).size).toBe(plan.length);
  });
});

describe('choosing which prayers ring', () => {
  it('rings only for the chosen prayers', () => {
    const d = prayerDay(karachi, '2026-09-27');
    const plan = planPrayerAlerts(karachi, '2026-09-27', new Date(d.fajr.getTime() - 60_000), 2, ['fajr', 'maghrib']);
    expect(plan.map((p) => p.prayer)).toEqual(['fajr', 'maghrib', 'fajr', 'maghrib']);
  });

  it('reads back what it wrote, in prayer order', () => {
    expect(parseAlertPrayers(serializeAlertPrayers(['isha', 'fajr']))).toEqual(['fajr', 'isha']);
  });

  it('means all five when nothing it knows is saved', () => {
    for (const v of [undefined, '', 'sunrise', 'nonsense']) {
      expect(parseAlertPrayers(v)).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
    }
  });

  it('switches one at a time and never down to none', () => {
    expect(toggleAlertPrayer(['fajr', 'isha'], 'isha')).toEqual(['fajr']);
    expect(toggleAlertPrayer(['fajr'], 'asr')).toEqual(['fajr', 'asr']);
    expect(toggleAlertPrayer(['fajr'], 'fajr')).toEqual(['fajr']);
  });
});

describe('highlightPrayer', () => {
  const day = '2026-09-27';
  const d = prayerDay(karachi, day);
  const at = (base: Date, mins: number) => new Date(base.getTime() + mins * 60_000);

  it('lights the next prayer between sunrise and dhuhr, where current is none', () => {
    const h = highlightPrayer(karachi, day, at(d.sunrise, 60));
    expect(h).toEqual({ filled: 'dhuhr', tomorrow: false, current: null });
  });

  it('keeps fajr lit until sunrise', () => {
    expect(highlightPrayer(karachi, day, at(d.fajr, 5)).filled).toBe('fajr');
  });

  it('lights the next one while another is in progress', () => {
    const h = highlightPrayer(karachi, day, at(d.asr, 10));
    expect(h).toEqual({ filled: 'maghrib', tomorrow: false, current: 'asr' });
  });

  it("lights tomorrow's fajr after isha", () => {
    const h = highlightPrayer(karachi, day, at(d.isha, 30));
    expect(h.filled).toBe('fajr');
    expect(h.tomorrow).toBe(true);
  });

  it("before today's fajr it is today's fajr, not tomorrow's", () => {
    const h = highlightPrayer(karachi, day, at(d.fajr, -30));
    expect(h.filled).toBe('fajr');
    expect(h.tomorrow).toBe(false);
  });
});

describe('Ishraq and Eid', () => {
  const { ishraqAt, parseIshraqMinutes, eidOn, eidSoon, eidPrayerAt } = jest.requireActual('../prayer') as typeof import('../prayer');

  it('puts Ishraq a chosen number of minutes after sunrise, 20 by default', () => {
    const d = prayerDay(karachi, '2026-09-27');
    expect(parseIshraqMinutes(undefined)).toBe(20);
    expect(parseIshraqMinutes('15')).toBe(15);
    expect(parseIshraqMinutes('7')).toBe(20);
    expect(ishraqAt(d, 20).getTime() - d.sunrise.getTime()).toBe(20 * 60_000);
  });

  it('finds the two Eids by the Hijri date, offset included', () => {
    // 1 Shawwal 1448 and 10 Dhu al-Hijjah 1448 by Umm al-Qura.
    const fitr = eidSoon('2027-03-07', 0, 5);
    expect(fitr?.kind).toBe('fitr');
    expect(eidOn(fitr!.day)).toBe('fitr');
    // A day's offset moves it by a day.
    expect(eidOn(fitr!.day, 1)).toBeNull();
    expect(eidSoon('2026-10-16')).toBeNull();
  });

  it("uses the masjid's Eid time when set, else Ishraq", () => {
    const d = prayerDay(karachi, '2026-09-27');
    const set = eidPrayerAt('2026-09-27', d, '07:30', 20);
    expect([set.getHours(), set.getMinutes()]).toEqual([7, 30]);
    expect(eidPrayerAt('2026-09-27', d, undefined, 20).getTime()).toBe(ishraqAt(d, 20).getTime());
  });
});

describe('how exactly the place is kept', () => {
  it('to about a kilometre, whoever wrote it', () => {
    expect(serializePlace({ lat: 24.86071, lng: 67.00114, place: 'Karachi', country: 'PK' })).toBe('24.86,67.00|Karachi|PK');
    expect(coarsePlace('24.8607,67.0011|Karachi|PK')).toBe('24.86,67.00|Karachi|PK');
    expect(coarsePlace('24.86,67.00|Karachi|PK')).toBe('24.86,67.00|Karachi|PK');
    expect(coarsePlace('garbage')).toBe('garbage');
  });

  it('which moves no prayer by more than a few seconds', () => {
    const at = (lat: number, lng: number) =>
      prayerDay({ place: { lat, lng, place: '', country: 'PK' }, method: 'karachi', madhab: 'hanafi' }, '2026-12-31' as never);
    const exact = at(24.8649, 67.0049);
    const kept = at(24.86, 67.0);
    for (const k of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const) {
      // The library rounds to whole minutes, so a few seconds can show as one.
      expect(Math.abs(exact[k].getTime() - kept[k].getTime())).toBeLessThanOrEqual(60_000);
    }
  });
});
