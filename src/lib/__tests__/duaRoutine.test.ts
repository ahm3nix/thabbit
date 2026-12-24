import { phraseOf, PLEASES_QURAN, SESSIONS, SESSION_KEYS } from '../duaContent';
import kahf from '../../quran/gen-public/s018.json';
import {
  countOf,
  itemsDone,
  nextUnfinished,
  parseCounts,
  parseTargets,
  routineForHour,
  serializeCounts,
  serializeTargets,
  tap,
  targetOf,
  untap, remindValue } from '../duaRoutine';

const morning = SESSIONS.morning;
const ikhlas = morning.items.find((i) => i.id === 'ikhlas')!;
const tahlil = morning.items.find((i) => i.id === 'tahlil')!;
const fatiha = SESSIONS.ill.items.find((i) => i.id === 'fatiha')!;

describe('counts', () => {
  it('round-trips', () => {
    const row = serializeCounts('2026-09-26', { ikhlas: 3, falaq: 2 });
    expect(row).toBe('2026-09-26|ikhlas=3,falaq=2');
    expect(parseCounts(row, true, '2026-09-26')).toEqual({ ikhlas: 3, falaq: 2 });
  });

  it('reads a daily routine from another day as empty — the midnight clear', () => {
    expect(parseCounts('2026-09-25|ikhlas=3', true, '2026-09-26')).toEqual({});
  });

  it('keeps the routine for the ill across days', () => {
    expect(parseCounts('2026-09-01|fatiha=2', false, '2026-09-26')).toEqual({ fatiha: 2 });
  });

  it('drops zeros when writing, so an untapped item costs nothing', () => {
    expect(serializeCounts('2026-09-26', { ikhlas: 0, nas: 1 })).toBe('2026-09-26|nas=1');
  });

  it('survives garbage without throwing', () => {
    expect(parseCounts(undefined, true, '2026-09-26')).toEqual({});
    expect(parseCounts('nonsense', true, '2026-09-26')).toEqual({});
    expect(parseCounts('2026-09-26|ikhlas=-1,falaq=x,=3,nas=2,BAD=1,big=100000', true, '2026-09-26')).toEqual({
      nas: 2,
    });
  });

  it('stays far under the backup limit even with every item full', () => {
    for (const key of SESSION_KEYS) {
      const s = SESSIONS[key];
      const full = Object.fromEntries(s.items.map((i) => [i.id, i.n]));
      expect(serializeCounts('2026-09-26', full).length).toBeLessThan(200);
    }
  });
});

describe('targets', () => {
  it('round-trips', () => {
    const row = serializeTargets({ 'ill.fatiha': 7, 'ill.arqika': 1 });
    expect(parseTargets(row)).toEqual({ 'ill.fatiha': 7, 'ill.arqika': 1 });
  });

  it('only honours a count the text allows', () => {
    expect(targetOf({ 'ill.fatiha': 7 }, 'ill', fatiha)).toBe(7);
    expect(targetOf({ 'ill.fatiha': 4 }, 'ill', fatiha)).toBe(fatiha.n);
    // Ikhlas in the morning has no choice at all: three times.
    expect(targetOf({ 'morning.ikhlas': 7 }, 'morning', ikhlas)).toBe(3);
  });
});

describe('tapping', () => {
  it('counts up to the target and refuses past it', () => {
    let c = {};
    for (let i = 0; i < 3; i++) c = tap(c, {}, 'morning', ikhlas)!;
    expect(countOf(c, {}, 'morning', ikhlas)).toBe(3);
    expect(tap(c, {}, 'morning', ikhlas)).toBeNull();
  });

  it('takes one back, never below zero', () => {
    expect(untap({ ikhlas: 1 }, {}, 'morning', ikhlas)).toEqual({ ikhlas: 0 });
    expect(untap({}, {}, 'morning', ikhlas)).toEqual({ ikhlas: 0 });
  });

  it('reads a count above a lowered target as the target', () => {
    // Seven fatihas done, then the target set back to one.
    expect(countOf({ fatiha: 7 }, { 'ill.fatiha': 1 }, 'ill', fatiha)).toBe(1);
  });

  it('knows which items are done and what comes next', () => {
    const c = { ikhlas: 3, falaq: 3, nas: 3 };
    expect(itemsDone(c, {}, 'morning', morning)).toBe(3);
    expect(nextUnfinished(c, {}, 'morning', morning)?.id).toBe('perfect');
    expect(tahlil.n).toBe(100);
  });
});

describe('routineForHour', () => {
  it('points at the routine the time of day belongs to', () => {
    expect(routineForHour(5)).toBe('morning');
    expect(routineForHour(11)).toBe('morning');
    expect(routineForHour(12)).toBe('evening');
    expect(routineForHour(19)).toBe('evening');
    expect(routineForHour(20)).toBe('sleep');
  });
});

describe('content', () => {
  it('gives every item a unique id within its routine', () => {
    for (const key of SESSION_KEYS) {
      const ids = SESSIONS[key].items.map((i) => i.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('counts only what a text counts', () => {
    // No narration gives these a number, so they are ticked, not counted.
    const ticked = (key: keyof typeof SESSIONS, id: string) => SESSIONS[key].items.find((i) => i.id === id)!;
    for (const [key, id] of [['morning', 'child'], ['morning', 'perfect'], ['evening', 'child'], ['ill', 'arqika'], ['ill', 'adhhib'], ['ill', 'eye']] as const) {
      expect(ticked(key, id).tick).toBe(true);
    }
    expect(ticked('evening', 'perfect').n).toBe(3);
    // Tirmidhi 2063: seven.
    expect(fatiha.n).toBe(7);
    expect(fatiha.choices).toEqual([1, 7]);
  });

  it('finds the pleases phrase in al-Kahf 18:39', () => {
    const phrase = phraseOf(kahf.ar[38], PLEASES_QURAN)!;
    // Compared without the marks, which the mushaf orders differently from a keyboard.
    const bare = phrase.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').replace(/ٱ/g, 'ا');
    expect(bare).toBe('ما شاء الله لا قوة إلا بالله');
  });

  it('has either Arabic, a Qur\'an reference, or a note on every item', () => {
    for (const key of SESSION_KEYS) {
      for (const it of SESSIONS[key].items) {
        expect(Boolean(it.ar || it.q || it.note)).toBe(true);
        expect(it.n).toBeGreaterThan(0);
        if (it.choices) expect(it.choices).toContain(it.n);
      }
    }
  });
});

describe('routineFor', () => {
  const { routineFor } = jest.requireActual('../duaRoutine') as typeof import('../duaRoutine');
  const at = (h: number, m = 0) => new Date(2026, 9, 16, h, m);
  const day = { fajr: at(4, 32), asr: at(15, 0), isha: at(18, 59) };

  it('follows the prayers when a place is set', () => {
    expect(routineFor(at(10, 11), day)).toBe('morning');
    expect(routineFor(at(13, 0), day)).toBe('morning');
    expect(routineFor(at(15, 1), day)).toBe('evening');
    expect(routineFor(at(19, 30), day)).toBe('sleep');
    expect(routineFor(at(2, 0), day)).toBe('sleep');
  });

  it('falls back to the clock with no place', () => {
    expect(routineFor(at(10), null)).toBe('morning');
    expect(routineFor(at(21), null)).toBe('sleep');
  });
});

describe('remindValue', () => {
  it('ties the evening to Asr whatever time was saved, and leaves off as off', () => {
    expect(remindValue('evening', '17:15')).toBe('asr');
    expect(remindValue('evening', 'asr')).toBe('asr');
    expect(remindValue('evening', '')).toBeUndefined();
    expect(remindValue('evening', undefined)).toBeUndefined();
    expect(remindValue('morning', '06:00')).toBe('06:00');
  });
});
