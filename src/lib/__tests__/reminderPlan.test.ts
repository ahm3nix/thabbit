import {
  clearOfRings,
  FRIDAY,
  HORIZON_DAYS,
  MIN_HORIZON_DAYS,
  isReminderIdentifier,
  planReminders,
  rangeFinished,
  reminderInstant,
  settledToday,
  todayTarget,
  urlForSubject,
  type ReminderSource,
} from '../reminderPlan';

const TODAY = '2026-08-17';
/** Well before any reminder time used below, so today's slot is still to come. */
const MORNING = new Date(2026, 7, 17, 6, 0, 0);

function category(
  over: Partial<{
    id: number;
    goal: number;
    at: string | null;
    read: number;
    remaining: number;
    due: number;
  }> = {},
): ReminderSource {
  const { id = 1, goal = 0, at = '20:30', read = 0, remaining, due } = over;
  return {
    subject: { kind: 'category', id, name: `Category ${id}`, dailyGoal: goal },
    remindAt: at,
    pagesToday: read,
    remaining,
    due,
  };
}

describe('settledToday', () => {
  it('takes a target at its word', () => {
    expect(settledToday(category({ goal: 3, read: 2 }))).toBe(false);
    expect(settledToday(category({ goal: 3, read: 3 }))).toBe(true);
    expect(settledToday(category({ goal: 3, read: 9 }))).toBe(true);
  });

  it('settles on one page when no target was named', () => {
    expect(settledToday(category({ goal: 0, read: 0 }))).toBe(false);
    expect(settledToday(category({ goal: 0, read: 1 }))).toBe(true);
  });

  /*
   * The bug this whole cap exists for. A forty-a-day target on a range with
   * twenty-one pages left could never be met, so today's slot was never
   * dropped, so the phone asked every evening of a range being read faithfully
   * every morning. Reported on device.
   */
  it('settles when the range runs out before the target does', () => {
    expect(settledToday(category({ goal: 40, read: 21, remaining: 21 }))).toBe(true);
    expect(settledToday(category({ goal: 40, read: 20, remaining: 21 }))).toBe(false);
  });

  it('leaves a target alone while the range is longer than it', () => {
    expect(settledToday(category({ goal: 5, read: 5, remaining: 300 }))).toBe(true);
    expect(settledToday(category({ goal: 5, read: 4, remaining: 300 }))).toBe(false);
  });

  it('settles a fractional target on the page that passes it', () => {
    expect(settledToday(category({ goal: 0.5, read: 0, remaining: 90 }))).toBe(false);
    expect(settledToday(category({ goal: 0.5, read: 1, remaining: 90 }))).toBe(true);
    expect(settledToday(category({ goal: 1.53, read: 1, remaining: 90 }))).toBe(false);
    expect(settledToday(category({ goal: 1.53, read: 2, remaining: 90 }))).toBe(true);
  });

  it('holds the app-wide reminder to the same one-page rule', () => {
    const app = (read: number): ReminderSource => ({
      subject: { kind: 'app' },
      remindAt: '20:30',
      pagesToday: read,
    });
    expect(settledToday(app(0))).toBe(false);
    expect(settledToday(app(1))).toBe(true);
  });
});

describe('planReminders', () => {
  it('fills a queue one reminder deep per day', () => {
    const plan = planReminders({ sources: [category()], today: TODAY, now: MORNING });
    expect(plan).toHaveLength(HORIZON_DAYS);
    expect(plan[0].day).toBe(TODAY);
    expect(plan[0].identifier).toBe('hifz-category-reminder-1@2026-08-17');
    expect(plan.at(-1)!.day).toBe('2026-08-30');
    expect(new Set(plan.map((p) => p.identifier)).size).toBe(plan.length);
  });

  it('fires at the time asked for, on the day asked for', () => {
    const [first] = planReminders({
      sources: [category({ at: '05:30' })],
      today: TODAY,
      now: new Date(2026, 7, 17, 4, 0, 0),
    });
    expect(first.at).toEqual(new Date(2026, 7, 17, 5, 30, 0, 0));
  });

  // The whole point of the rewrite: a day already read has no reminder in it.
  it('leaves today out when today is already done', () => {
    const plan = planReminders({
      sources: [category({ goal: 2, read: 2 })],
      today: TODAY,
      now: MORNING,
    });
    expect(plan).toHaveLength(HORIZON_DAYS - 1);
    expect(plan[0].day).toBe('2026-08-18');
  });

  it('keeps today when the target is only part done', () => {
    const plan = planReminders({
      sources: [category({ goal: 2, read: 1 })],
      today: TODAY,
      now: MORNING,
    });
    expect(plan[0].day).toBe(TODAY);
  });

  // Tomorrow has not happened. Skipping it because today was read would be the
  // app deciding the habit is safe.
  it('never skips a day after today', () => {
    const plan = planReminders({
      sources: [category({ goal: 1, read: 5 })],
      today: TODAY,
      now: MORNING,
    });
    expect(plan.map((p) => p.day)).not.toContain(TODAY);
    expect(plan).toHaveLength(HORIZON_DAYS - 1);
  });

  /*
   * A one-shot alarm for a past instant does not expire quietly — it is
   * delivered at once. Without this, opening the app at nine in the evening
   * would ring for the eight o'clock reminder every single time.
   */
  it('drops today once its time has gone by', () => {
    const plan = planReminders({
      sources: [category({ at: '20:30' })],
      today: TODAY,
      now: new Date(2026, 7, 17, 21, 0, 0),
    });
    expect(plan[0].day).toBe('2026-08-18');
  });

  it('keeps today right up to the minute', () => {
    const plan = planReminders({
      sources: [category({ at: '20:30' })],
      today: TODAY,
      now: new Date(2026, 7, 17, 20, 29, 59),
    });
    expect(plan[0].day).toBe(TODAY);
  });

  it('ignores a subject that wants no reminder', () => {
    expect(planReminders({ sources: [category({ at: null })], today: TODAY, now: MORNING })).toEqual([]);
    expect(
      planReminders({ sources: [category({ at: 'half past' })], today: TODAY, now: MORNING }),
    ).toEqual([]);
  });

  it('shares one queue out between subjects rather than multiplying it', () => {
    const sources = [1, 2, 3, 4, 5, 6].map((id) => category({ id }));
    const plan = planReminders({
      sources,
      today: TODAY,
      now: MORNING,
      maxScheduled: 24,
    });
    expect(plan).toHaveLength(24);
    for (const id of [1, 6]) {
      expect(plan.filter((p) => p.subject.kind === 'category' && p.subject.id === id)).toHaveLength(4);
    }
  });

  it('will not thin the queue below the floor, however many subjects there are', () => {
    const sources = Array.from({ length: 40 }, (_, i) => category({ id: i + 1 }));
    const plan = planReminders({ sources, today: TODAY, now: MORNING, maxScheduled: 24 });
    expect(plan).toHaveLength(40 * MIN_HORIZON_DAYS);
  });

  it('names the app-wide reminder apart from the categories', () => {
    const plan = planReminders({
      sources: [{ subject: { kind: 'app' }, remindAt: '09:00', pagesToday: 0 }],
      today: TODAY,
      now: MORNING,
    });
    expect(plan[0].identifier).toBe('hifz-daily-reminder@2026-08-17');
  });
});

describe('isReminderIdentifier', () => {
  it('claims this app’s own, in both the old shape and the new', () => {
    expect(isReminderIdentifier('hifz-daily-reminder')).toBe(true);
    expect(isReminderIdentifier('hifz-daily-reminder@2026-08-17')).toBe(true);
    expect(isReminderIdentifier('hifz-category-reminder-3')).toBe(true);
    expect(isReminderIdentifier('hifz-category-reminder-3@2026-08-17')).toBe(true);
  });

  it('leaves anything else alone', () => {
    expect(isReminderIdentifier('some-other-app')).toBe(false);
    expect(isReminderIdentifier('')).toBe(false);
  });
});

describe('reminderInstant', () => {
  it('is local midnight plus the time, not UTC', () => {
    const at = reminderInstant('2026-08-17', { hour: 5, minute: 30 });
    expect(at.getFullYear()).toBe(2026);
    expect(at.getMonth()).toBe(7);
    expect(at.getDate()).toBe(17);
    expect(at.getHours()).toBe(5);
    expect(at.getMinutes()).toBe(30);
  });
});

describe('todayTarget', () => {
  it('is the goal when the range is longer than it', () => {
    expect(todayTarget(category({ goal: 5, remaining: 300 }))).toBe(5);
  });

  it('is what the range has left when that is less', () => {
    expect(todayTarget(category({ goal: 40, remaining: 21 }))).toBe(21);
  });

  it('is nothing at all when no goal was named', () => {
    expect(todayTarget(category({ goal: 0, remaining: 300 }))).toBe(0);
    expect(todayTarget({ subject: { kind: 'app' }, remindAt: '20:30', pagesToday: 0 })).toBe(0);
  });

  // A source assembled without the range — the app-wide reminder, or an older
  // caller — falls back to the raw goal rather than to zero, which would turn
  // every category reminder into the one-page rule.
  it('falls back to the goal when the range is unknown', () => {
    expect(todayTarget(category({ goal: 5 }))).toBe(5);
  });
});

describe('a finished range', () => {
  it('is recognised', () => {
    expect(rangeFinished(category({ remaining: 0 }))).toBe(true);
    expect(rangeFinished(category({ remaining: 1 }))).toBe(false);
    expect(rangeFinished(category({}))).toBe(false);
  });

  /*
   * "Read your forty pages" against a full bar is the reminder that teaches
   * people to switch reminders off. Today already offers the next round; until
   * one is started there is nothing to ask for.
   *
   * The one exception is a page that has gone quiet, which keeps today's slot
   * and nothing after it — see the last describe in this file.
   */
  it('is dropped from the queue entirely when nothing has gone quiet', () => {
    const plan = planReminders({
      sources: [category({ goal: 40, remaining: 0 })],
      today: TODAY,
      now: MORNING,
    });
    expect(plan).toEqual([]);
  });

  it('does not take the other categories down with it', () => {
    const plan = planReminders({
      sources: [category({ id: 1, remaining: 0 }), category({ id: 2, remaining: 50 })],
      today: TODAY,
      now: MORNING,
    });
    expect(new Set(plan.map((p) => p.subject.kind === 'category' && p.subject.id))).toEqual(
      new Set([2]),
    );
  });
});

describe('what a reminder asks for', () => {
  it('asks for the whole target on a day nothing has been read', () => {
    const plan = planReminders({
      sources: [category({ goal: 10, remaining: 300 })],
      today: TODAY,
      now: MORNING,
    });
    expect(plan[0].pages).toBe(10);
    expect(plan[1].pages).toBe(10);
  });

  // Someone who has read eight of their ten does not want to be told at half
  // eight in the evening to read ten.
  it('asks only for what is left of today, on today', () => {
    const plan = planReminders({
      sources: [category({ goal: 10, read: 8, remaining: 300 })],
      today: TODAY,
      now: MORNING,
    });
    expect(plan[0].day).toBe(TODAY);
    expect(plan[0].pages).toBe(2);
    expect(plan[1].pages).toBe(10);
  });

  it('rounds a fraction up to the page it can name', () => {
    const plan = planReminders({
      sources: [category({ goal: 0.5, remaining: 300 })],
      today: TODAY,
      now: MORNING,
    });
    expect(plan[0].pages).toBe(1);
  });

  it('names no amount when no goal was set', () => {
    const plan = planReminders({ sources: [category()], today: TODAY, now: MORNING });
    expect(plan[0].pages).toBe(0);
  });
});


/**
 * How many pages have gone quiet — carried onto today's alarm and no other.
 *
 * A notification's words are fixed when it is queued and the queue runs a
 * fortnight ahead, so a count worked out now would be stale on every day but
 * the first. The rule is worth pinning because it is invisible from the outside:
 * the wrong version still shows a plausible number, just not a true one.
 */
describe('pages that have gone quiet', () => {
  it('rides on today and on nothing after it', () => {
    const plan = planReminders({
      sources: [category({ due: 6 })],
      today: TODAY,
      now: MORNING,
    });
    expect(plan[0].day).toBe(TODAY);
    expect(plan[0].due).toBe(6);
    for (const later of plan.slice(1)) expect(later.due).toBe(0);
  });

  it('is zero when the extra is off, which is not the same as nothing being due', () => {
    // `undefined` is what "the app is not tracking this" looks like coming in;
    // what must never happen is a reminder asserting a figure it does not have.
    const plan = planReminders({ sources: [category()], today: TODAY, now: MORNING });
    for (const item of plan) expect(item.due).toBe(0);
  });

  it('still reaches a category whose range is finished', () => {
    // The case the whole line exists for: nothing left to cover, and pages
    // slipping anyway. `remaining: 0` drops today's *ask*, not today's slot.
    const plan = planReminders({
      sources: [category({ goal: 2, remaining: 0, due: 9 })],
      today: TODAY,
      now: MORNING,
    });
    const todaySlot = plan.find((p) => p.day === TODAY);
    expect(todaySlot?.due ?? 0).toBe(9);
  });
});

describe('ruqyah reminders', () => {
  const dua = (done: number, total = 8) => ({
    subject: { kind: 'dua' as const, routine: 'morning' as const, done, total },
    remindAt: '06:00',
    pagesToday: done >= total ? 1 : 0,
  });
  const now = new Date(2026, 8, 26, 5, 0);

  it('rings today while the routine is unfinished, and every day after', () => {
    const plan = planReminders({ sources: [dua(3)], today: '2026-09-26', now });
    expect(plan[0].day).toBe('2026-09-26');
    expect(plan[0].identifier).toBe('hifz-dua-reminder-morning@2026-09-26');
    expect(isReminderIdentifier(plan[0].identifier)).toBe(true);
  });

  it('stays quiet today once the routine is finished', () => {
    const plan = planReminders({ sources: [dua(8)], today: '2026-09-26', now });
    expect(plan.some((p) => p.day === '2026-09-26')).toBe(false);
    expect(plan.some((p) => p.day === '2026-09-27')).toBe(true);
  });
  it('rings at Asr when asked, at each day\'s own Asr time', () => {
    // A stand-in for Asr that moves a minute a day, as it does through the year.
    const asr = (day: string) => [{ hour: 15, minute: Number(day.slice(8)) }];
    const plan = planReminders({
      sources: [{ ...dua(0), subject: { ...dua(0).subject, routine: 'evening' }, remindAt: 'asr', timesOn: asr }],
      today: '2026-09-26',
      now,
    });
    expect(plan[0].at).toEqual(new Date(2026, 8, 26, 15, 26));
    expect(plan[1].at).toEqual(new Date(2026, 8, 27, 15, 27));
  });
});

describe('the Friday al-Kahf reminder', () => {
  const kahf = (over: Partial<ReminderSource> = {}): ReminderSource => ({
    subject: { kind: 'kahf', page: 293 },
    remindAt: '09:00',
    pagesToday: 0,
    weekdays: [FRIDAY],
    ...over,
  });

  it('rings on Fridays only, the whole fortnight ahead', () => {
    // 2026-08-17 is a Monday.
    const plan = planReminders({ sources: [kahf()], today: TODAY, now: MORNING });
    expect(plan.map((p) => p.day)).toEqual(['2026-08-21', '2026-08-28']);
    expect(new Set(plan.map((p) => p.identifier)).size).toBe(2);
  });

  it('takes no share of the queue from the daily reminders', () => {
    const daily = Array.from({ length: 4 }, (_, i) => category({ id: i + 1 }));
    const without = planReminders({ sources: daily, today: TODAY, now: MORNING, maxScheduled: 20 });
    const withKahf = planReminders({ sources: [...daily, kahf()], today: TODAY, now: MORNING, maxScheduled: 20 });
    expect(withKahf.filter((p) => p.subject.kind === 'category')).toEqual(without);
  });

  it('stays quiet on a Friday it has been read', () => {
    const friday = new Date(2026, 7, 21, 6, 0, 0);
    const plan = planReminders({ sources: [kahf({ pagesToday: 1 })], today: '2026-08-21', now: friday });
    expect(plan.map((p) => p.day)).toEqual(['2026-08-28']);
  });

  it('is one of the app’s own, so the reconcile can cancel it', () => {
    const [first] = planReminders({ sources: [kahf()], today: TODAY, now: MORNING });
    expect(isReminderIdentifier(first.identifier)).toBe(true);
  });
});

describe('urlForSubject', () => {
  it('opens what each reminder is about', () => {
    expect(urlForSubject({ kind: 'category', id: 4, name: 'Sabaq', dailyGoal: 2 })).toBe('/read?category=4');
    expect(urlForSubject({ kind: 'dua', routine: 'evening', done: 0, total: 9 })).toBe('/dua/evening');
    expect(urlForSubject({ kind: 'kahf', page: 293 })).toBe('/read?page=293');
    expect(urlForSubject({ kind: 'app' })).toBe('/');
  });
});

describe('several times a day', () => {
  // 2026-08-17 is a Monday; the Friday after it is the 21st.
  const friday = (over: Parameters<typeof category>[0] = {}): ReminderSource => ({
    ...category({ at: '07:00,13:30,17:00', ...over }),
    weekdays: [FRIDAY],
  });

  it('plans one reminder for each time, told apart by the time', () => {
    const plan = planReminders({ sources: [category({ at: '07:00,20:30' })], today: TODAY, now: MORNING });
    expect(plan.filter((p) => p.day <= '2026-08-18').map((p) => p.identifier)).toEqual([
      'hifz-category-reminder-1@2026-08-17#0700',
      'hifz-category-reminder-1@2026-08-17#2030',
      'hifz-category-reminder-1@2026-08-18#0700',
      'hifz-category-reminder-1@2026-08-18#2030',
    ]);
  });

  it('keeps the old id for a category with a single time', () => {
    const plan = planReminders({ sources: [category({ at: '20:30' })], today: TODAY, now: MORNING, horizonDays: 1 });
    expect(plan[0].identifier).toBe('hifz-category-reminder-1@2026-08-17');
  });

  it("drops today's times that have gone by, and keeps the ones still to come", () => {
    const noon = new Date(2026, 7, 17, 12, 0, 0);
    const plan = planReminders({ sources: [category({ at: '07:00,13:30' })], today: TODAY, now: noon });
    expect(plan.filter((p) => p.day === TODAY).map((p) => p.at.getHours())).toEqual([13]);
  });

  it("stands every one of today's down once today is done", () => {
    const plan = planReminders({ sources: [category({ at: '07:00,13:30', read: 1 })], today: TODAY, now: MORNING });
    expect(plan.some((p) => p.day === TODAY)).toBe(false);
    expect(plan.filter((p) => p.day === '2026-08-18')).toHaveLength(2);
  });

  it('rings a Friday category only on Fridays, at each of its times', () => {
    const plan = planReminders({ sources: [friday()], today: TODAY, now: MORNING });
    expect([...new Set(plan.map((p) => p.day))]).toEqual(['2026-08-21', '2026-08-28']);
    expect(plan.filter((p) => p.day === '2026-08-21').map((p) => `${p.at.getHours()}:${p.at.getMinutes()}`)).toEqual([
      '7:0',
      '13:30',
      '17:0',
    ]);
  });

  it('shares the queue out by alarms, so three times a day costs three', () => {
    const plan = planReminders({
      sources: [category({ id: 1, at: '07:00,13:30,17:00' }), category({ id: 2, at: '20:30' })],
      today: TODAY,
      now: MORNING,
      maxScheduled: 24,
    });
    // Four alarms a day into twenty-four is six days deep.
    expect(plan.filter((p) => p.subject.kind === 'category' && p.subject.id === 2)).toHaveLength(6);
  });
});

describe('a category read on chosen weekdays', () => {
  // Monday 2026-08-17; Friday is the 21st. The clock below is that Friday morning.
  const FRI = '2026-08-21';
  const FRI_MORNING = new Date(2026, 7, 21, 6, 0, 0);
  const weekly = (over: Parameters<typeof category>[0] = {}): ReminderSource => ({
    ...category({ at: '07:00,13:30', ...over }),
    weekdays: [FRIDAY],
  });

  it('keeps ringing through the day until the whole range is read, when no target is named', () => {
    const plan = planReminders({ sources: [weekly({ read: 3, remaining: 9 })], today: FRI, now: FRI_MORNING });
    expect(plan.filter((p) => p.day === FRI)).toHaveLength(2);
  });

  it("stands today's down once the range is read", () => {
    const plan = planReminders({ sources: [weekly({ read: 12, remaining: 0 })], today: FRI, now: FRI_MORNING });
    expect(plan.some((p) => p.day === FRI)).toBe(false);
  });

  it('keeps next Friday queued after this one is finished, since that Friday starts again', () => {
    // Finished on Friday; the phone may not open the app again until after next Friday.
    const plan = planReminders({ sources: [weekly({ read: 12, remaining: 0 })], today: FRI, now: FRI_MORNING });
    expect([...new Set(plan.map((p) => p.day))]).toEqual(['2026-08-28']);
  });

  it('still settles on its target when one is named', () => {
    const plan = planReminders({ sources: [weekly({ goal: 2, read: 2, remaining: 10 })], today: FRI, now: FRI_MORNING });
    expect(plan.some((p) => p.day === FRI)).toBe(false);
  });
});

describe('keeping clear of the adhan', () => {
  // His report, 2026-12-25: a chime on the same second as the Asr adhan.
  const adhan = new Date(2026, 7, 17, 15, 0).getTime();
  const at = (h: number, m: number) => new Date(2026, 7, 17, h, m);

  it('waits until five minutes after one, and leaves the rest alone', () => {
    expect(clearOfRings(at(15, 0), [adhan])).toEqual(at(15, 5));
    expect(clearOfRings(at(15, 4), [adhan])).toEqual(at(15, 5));
    expect(clearOfRings(at(14, 58), [adhan])).toEqual(at(14, 58));
    expect(clearOfRings(at(15, 5), [adhan])).toEqual(at(15, 5));
  });

  it('is not moved off the adhan on to the iqama', () => {
    expect(clearOfRings(at(15, 0), [at(15, 5).getTime(), adhan])).toEqual(at(15, 10));
  });

  it('is still wanted while the adhan is sounding', () => {
    const plan = planReminders({ sources: [category({ at: '15:00' })], today: TODAY, now: at(15, 2), rings: [adhan] });
    expect(plan[0]).toMatchObject({ day: TODAY, at: at(15, 5) });
  });
});
