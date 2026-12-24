import {
  formatReminderTime,
  formatReminderTimes,
  parseReminderTime,
  parseReminderTimes,
  to12Hour,
  to24Hour,
  withHour12,
  withMeridiem,
} from '../reminderTime';

describe('parseReminderTime', () => {
  it('parses a stored time', () => {
    expect(parseReminderTime('20:30')).toEqual({ hour: 20, minute: 30 });
    expect(parseReminderTime('05:00')).toEqual({ hour: 5, minute: 0 });
    expect(parseReminderTime('5:00')).toEqual({ hour: 5, minute: 0 });
    expect(parseReminderTime('00:00')).toEqual({ hour: 0, minute: 0 });
    expect(parseReminderTime('23:59')).toEqual({ hour: 23, minute: 59 });
  });

  it('is null when nothing is stored', () => {
    expect(parseReminderTime(undefined)).toBeNull();
    expect(parseReminderTime('')).toBeNull();
  });

  it('rejects out-of-range times rather than scheduling nonsense', () => {
    expect(parseReminderTime('24:00')).toBeNull();
    expect(parseReminderTime('23:60')).toBeNull();
    expect(parseReminderTime('99:99')).toBeNull();
  });

  it('rejects malformed input', () => {
    expect(parseReminderTime('20')).toBeNull();
    expect(parseReminderTime('20:3')).toBeNull();
    expect(parseReminderTime('8pm')).toBeNull();
    expect(parseReminderTime('20:30:00')).toBeNull();
    expect(parseReminderTime('-1:00')).toBeNull();
  });
});

describe('formatReminderTime', () => {
  it('zero-pads both parts', () => {
    expect(formatReminderTime({ hour: 5, minute: 0 })).toBe('05:00');
    expect(formatReminderTime({ hour: 20, minute: 30 })).toBe('20:30');
    expect(formatReminderTime({ hour: 0, minute: 5 })).toBe('00:05');
  });

  it('round-trips with parseReminderTime', () => {
    for (const hour of [0, 5, 12, 23]) {
      for (const minute of [0, 7, 30, 59]) {
        expect(parseReminderTime(formatReminderTime({ hour, minute }))).toEqual({ hour, minute });
      }
    }
  });
});

/**
 * The 12-hour reading. Midnight and noon are the whole of the difficulty: both
 * are "12" on a clock face and neither is 0 or 12 in the obvious modulus.
 */
describe('to12Hour', () => {
  it('reads midnight as 12 AM and noon as 12 PM', () => {
    expect(to12Hour(0)).toEqual({ hour: 12, meridiem: 'am' });
    expect(to12Hour(12)).toEqual({ hour: 12, meridiem: 'pm' });
  });

  it('reads the ordinary hours', () => {
    expect(to12Hour(5)).toEqual({ hour: 5, meridiem: 'am' });
    expect(to12Hour(11)).toEqual({ hour: 11, meridiem: 'am' });
    expect(to12Hour(13)).toEqual({ hour: 1, meridiem: 'pm' });
    expect(to12Hour(20)).toEqual({ hour: 8, meridiem: 'pm' });
    expect(to12Hour(23)).toEqual({ hour: 11, meridiem: 'pm' });
  });
});

describe('to24Hour', () => {
  it('is the inverse of to12Hour for every hour of the day', () => {
    for (let hour = 0; hour < 24; hour++) {
      const face = to12Hour(hour);
      expect(to24Hour(face.hour, face.meridiem)).toBe(hour);
    }
  });
});

describe('withMeridiem', () => {
  it('moves the hour twelve without touching the minute', () => {
    expect(withMeridiem({ hour: 8, minute: 30 }, 'pm')).toEqual({ hour: 20, minute: 30 });
    expect(withMeridiem({ hour: 20, minute: 30 }, 'am')).toEqual({ hour: 8, minute: 30 });
  });

  it('leaves a time already on that side alone', () => {
    expect(withMeridiem({ hour: 5, minute: 0 }, 'am')).toEqual({ hour: 5, minute: 0 });
    expect(withMeridiem({ hour: 0, minute: 0 }, 'am')).toEqual({ hour: 0, minute: 0 });
    expect(withMeridiem({ hour: 12, minute: 0 }, 'pm')).toEqual({ hour: 12, minute: 0 });
  });
});

describe('withHour12', () => {
  it('keeps the side the time was already on', () => {
    expect(withHour12({ hour: 20, minute: 30 }, 9)).toEqual({ hour: 21, minute: 30 });
    expect(withHour12({ hour: 5, minute: 30 }, 9)).toEqual({ hour: 9, minute: 30 });
  });

  it('handles the 12 at either end of the face', () => {
    expect(withHour12({ hour: 20, minute: 0 }, 12)).toEqual({ hour: 12, minute: 0 });
    expect(withHour12({ hour: 5, minute: 0 }, 12)).toEqual({ hour: 0, minute: 0 });
  });
});

describe('several reminder times', () => {
  it('reads a list, sorted, without repeats or junk', () => {
    expect(parseReminderTimes('17:00,07:00,17:00,99:00')).toEqual([
      { hour: 7, minute: 0 },
      { hour: 17, minute: 0 },
    ]);
  });

  it('reads the single time every row before 2026-10-24 holds', () => {
    expect(parseReminderTimes('20:30')).toEqual([{ hour: 20, minute: 30 }]);
    expect(parseReminderTimes(null)).toEqual([]);
  });

  it('writes no times as null, which is the reminder off', () => {
    expect(formatReminderTimes([])).toBeNull();
    expect(formatReminderTimes([{ hour: 13, minute: 30 }, { hour: 7, minute: 0 }])).toBe('07:00,13:30');
  });
});
