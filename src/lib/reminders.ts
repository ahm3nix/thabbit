import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { alarmsAvailable, setCardSchedule, testAlarm } from '../../modules/taahud-alarm';

import { effectiveGender, useGenderPrefs, type Gender } from '@/state/genderPrefs';
import { useLangPrefs } from '@/state/langPrefs';
import { today } from '@/state/devClock';

import { SESSIONS } from './duaContent';
import {
  ALERT_PRAYERS,
  planPrayerAlerts,
  PRAYER_ALERT_DAYS,
  PRAYER_ALERT_PREFIX,
  type PlannedPrayerAlert,
  type PrayerConfig,
  type PrayerName,
} from './prayer';
import { translate, type Key, type Lang, type Vars } from './i18n';
import { channelFor, channelsFor, kindOfSubject, staleChannelIds, type ChannelKind } from './reminderChannels';
import { reconcile, type Queued, type Wanted } from './reminderReconcile';
import {
  APP_REMINDER_PREFIX,
  isReminderIdentifier,
  planReminders,
  type PlannedReminder,
  type ReminderSource,
  type ReminderSubject,
  urlForSubject,
} from './reminderPlan';

/**
 * The catalogue, outside React.
 *
 * A notification is written when it is scheduled, not when it fires, and the
 * scheduling happens in event handlers and at boot rather than in a component.
 * `useLangPrefs.getState()` is the same live copy `useT` reads, so a reminder is
 * written in the language the app is in — and rescheduled in the new one when
 * that changes, because the language screen re-syncs.
 */
function lang(): Lang {
  const { pref, system } = useLangPrefs.getState();
  return pref === 'system' ? system : pref;
}

function tr(key: Key, vars?: Vars): string {
  return translate(lang(), key, vars);
}

/*
 * Reminders to sit down with the mushaf.
 *
 * Local notifications only — no push, no server, nothing to sign up for. Per the
 * SDK 57 docs these still work in Expo Go on Android, so this is testable
 * without a development build.
 *
 * What to schedule is decided in `reminderPlan.ts`, which has no idea
 * expo-notifications exists; this file is only the hands. See that file for why
 * the app stopped using repeating daily alarms.
 */

/**
 * What to do with a notification that arrives while the app is open.
 *
 * Without a handler expo-notifications drops foreground notifications on the
 * floor — no banner, and no sound. That is a defensible default for a chat app
 * whose messages are already on screen, and the wrong one here twice over: the
 * Test button below would demonstrate silence, and a reminder that happened to
 * fire while the mushaf was open would vanish rather than be dismissed.
 *
 * Set at module scope, which is early enough: this module is imported from the
 * reminder reconcile that runs during boot, well before any alarm can land.
 * The badge is left alone — this app has never used one.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** The voice the reminders speak in: the first answer the app asks for. */
function gender(): Gender {
  return effectiveGender(useGenderPrefs.getState().gender);
}

/** What each channel is called in Android's notification settings. */
const CHANNEL_TEXT: Record<ChannelKind, { name: Key; description: Key }> = {
  quran: { name: 'reminder.channelQuran', description: 'reminder.channelQuranHint' },
  morning: { name: 'reminder.channelMorning', description: 'reminder.channelAdhkarHint' },
  evening: { name: 'reminder.channelEvening', description: 'reminder.channelAdhkarHint' },
  sleep: { name: 'reminder.channelSleep', description: 'reminder.channelAdhkarHint' },
  adhan: { name: 'reminder.channelAdhan', description: 'reminder.channelAdhanHint' },
};

/**
 * The channels the reminders ring on, one per kind — see
 * `src/lib/reminderChannels.ts` for why there are several and why each voice
 * has its own.
 *
 * Made once per voice per launch. A channel that already exists keeps its sound
 * (Android's rule), but its name and description are updated, so a language
 * change reaches the system settings too.
 */
let channelsReadyFor: Gender | null = null;

async function ensureChannels(): Promise<Gender | null> {
  if (Platform.OS !== 'android') return null;
  const g = gender();
  if (channelsReadyFor === g) return g;
  for (const spec of channelsFor(g)) {
    await Notifications.setNotificationChannelAsync(spec.id, {
      name: tr(CHANNEL_TEXT[spec.kind].name),
      description: tr(CHANNEL_TEXT[spec.kind].description),
      importance: Notifications.AndroidImportance.HIGH,
      sound: spec.sound,
      vibrationPattern: [0, 200, 180, 200],
    });
  }
  await Promise.all(
    staleChannelIds(g).map((id) => Notifications.deleteNotificationChannelAsync(id).catch(() => {})),
  );
  channelsReadyFor = g;
  return g;
}

/** The channel id and sound for one kind, in the current voice. */
function ring(kind: ChannelKind, ready: Gender | null): { sound: string; channelId?: string } {
  const spec = channelFor(kind, ready ?? gender());
  return ready ? { sound: spec.sound, channelId: spec.id } : { sound: spec.sound };
}

/** Whether notifications are allowed right now, without asking. */
export async function hasPermission(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

export async function ensurePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  /*
   * The channel first. Android 13 will not show the notification prompt to an
   * app that has no channel yet (the SDK 57 docs say so in as many words), and
   * asking before `ensureChannels` is how a fresh install came to report
   * "notifications are off" without ever having asked.
   *
   * Nor is `canAskAgain` trusted to skip the request: when Android really will
   * not ask again, the request simply comes back denied, and the caller offers
   * the way into Android's settings.
   */
  await ensureChannels();
  const asked = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: false, allowSound: true },
  });
  return asked.granted;
}

/**
 * Title and body for one planned day, in the language the app is in now.
 *
 * **The amount is the plan's, not the category's.** `item.pages` is what is
 * left of the day where the day has already been started, and the whole target
 * on days that have not — see `PlannedReminder.pages`. Reading the raw goal off
 * the category was how a reminder came to ask for ten pages from someone who
 * had read eight of them that morning.
 */
function contentFor(item: PlannedReminder): { title: string; body: string } {
  const { subject } = item;
  /*
   * What has gone quiet, appended rather than substituted.
   *
   * The ask comes first because it is the thing to *do*; the overdue count is
   * context for why it matters today rather than an instruction of its own. On
   * a day with nothing to read but pages going stale — a finished range — it
   * stands alone, which is the case the whole line exists for.
   */
  const overdue = item.due > 0 ? tr('reminder.pushDue', { count: item.due }) : '';
  const join = (ask: string) => (overdue ? `${ask} · ${overdue}` : ask);

  if (subject.kind === 'app') {
    return { title: tr('reminder.pushTitle'), body: join(tr('reminder.pushBody')) };
  }
  if (subject.kind === 'kahf') {
    return { title: tr('kahf.pushTitle'), body: tr('kahf.pushBody') };
  }
  if (subject.kind === 'dua') {
    const s = SESSIONS[subject.routine];
    const name = s.name[lang()] ?? s.name.en;
    return {
      title: tr('reminder.duaTitle', { name }),
      // Progress only on today's slot and only once begun: a count queued now is
      // tomorrow's alarm carrying today's number otherwise.
      body:
        item.day === today() && subject.done > 0
          ? tr('reminder.duaBody', { done: subject.done, total: subject.total })
          : tr('reminder.duaBodyNone', { name, mins: s.mins }),
    };
  }
  return {
    title: subject.name,
    body: join(
      item.pages > 0
        ? tr('reminder.pushCategoryPages', { count: item.pages })
        : tr('reminder.pushCategoryBody'),
    ),
  };
}

/**
 * Brings the scheduled notifications in line with what the plan asks for.
 *
 * Written as a reconcile rather than a pair of add/remove calls because the
 * things that invalidate a reminder are diffuse — renaming a category, deleting
 * it, changing its daily amount, changing the app's language, restoring a
 * backup, reading a page, the day turning over — and every one of them ends up
 * here with the current rows. Anything scheduled under this app's prefixes that
 * the plan does not ask for is cancelled, which is also how an install upgrading
 * from the old repeating alarms sheds them.
 *
 * **Nothing is cancelled to be put back** (since 2026-10-16). It used to cancel
 * everything and re-queue the plan one call at a time, and an alarm that fell
 * due in between was lost for good — expo drops a one-shot whose moment has
 * passed. Now a reminder whose time, words and channel are unchanged is left
 * alone, a changed one is replaced in place under its identifier (so a rename
 * or a language change still reaches every queued day), and only what the
 * plan no longer wants is cancelled. Anything about to ring is never touched.
 * See `reminderReconcile.ts`.
 *
 * Silently does nothing if notification permission has been refused: this runs
 * at boot, and a permission prompt nobody asked for on launch is the wrong way
 * to find out about a feature.
 */
export async function syncReminders(
  sources: readonly ReminderSource[],
  prayer: PrayerConfig | null = null,
  /** The prayers the adhan rings for — see `parseAlertPrayers`. */
  which: readonly PrayerName[] = ALERT_PRAYERS,
  /** When the adhan and iqama sound: no reminder chimes over them. */
  rings: readonly number[] = [],
): Promise<void> {
  const now = new Date();
  const plan = planReminders({ sources, today: today(), now, rings });
  const adhan = prayer ? planPrayerAlerts(prayer, today(), now, PRAYER_ALERT_DAYS, which) : [];

  const queued = (await Notifications.getAllScheduledNotificationsAsync())
    .filter((n) => isReminderIdentifier(n.identifier))
    .map(toQueued);

  /*
   * What the plan wants, with the words and channel each would be sent with —
   * so an unchanged reminder is recognised and left alone. With nothing
   * wanted, or notifications refused, the wanted list is empty and the
   * reconcile cancels what is queued, as the old cancel-everything did.
   */
  const wanted: (Wanted & { request: Notifications.NotificationRequestInput })[] = [];
  if ((plan.length || adhan.length) && (await ensurePermission())) {
    const ready = await ensureChannels();
    for (const item of plan) wanted.push(withRequest(requestFor(item, ready)));
    for (const item of adhan) wanted.push(withRequest(prayerRequestFor(item, ready)));
  }

  /*
   * Where the native module is built in, a reminder comes as a card (his ask,
   * 2026-12-22), so the whole list is handed over and expo's queue is emptied.
   */
  if (alarmsAvailable) await setCardSchedule(wanted.map(cardFor));

  const { schedule, cancel } = reconcile(queued, alarmsAvailable ? [] : wanted, now.getTime());
  await Promise.all(cancel.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
  /*
   * One at a time, and one failure does not stop the rest. The du'a routines
   * come last in the plan, so a single refused alarm earlier on used to be
   * enough to leave every one of them unqueued, silently.
   */
  for (const item of schedule) {
    await Notifications.scheduleNotificationAsync(item.request).catch(() => {});
  }
}

/** One reminder as the native side takes it: its words, its channel, and where a tap goes. */
function cardFor(w: Wanted & { request: Notifications.NotificationRequestInput }) {
  const url = (w.request.content.data as { url?: unknown } | undefined)?.url;
  return {
    id: `card:${w.identifier}`,
    at: w.at,
    kind: 'card',
    title: w.title,
    body: w.body,
    channel: w.channel ?? '',
    url: typeof url === 'string' ? url : '/',
    words: { open: tr('card.open'), close: tr('card.close') },
  };
}

/** A queued request in the reconcile's terms. Android gives a date trigger back as `{ type: 'date', value: <ms> }`. */
function toQueued(n: Notifications.NotificationRequest): Queued {
  const trigger = n.trigger as { value?: unknown; channelId?: unknown } | null;
  return {
    identifier: n.identifier,
    at: typeof trigger?.value === 'number' ? trigger.value : null,
    title: n.content.title ?? undefined,
    body: n.content.body ?? undefined,
    channel: typeof trigger?.channelId === 'string' ? trigger.channelId : undefined,
  };
}

function withRequest(request: Notifications.NotificationRequestInput & { identifier: string }) {
  const trigger = request.trigger as { date: Date; channelId?: string };
  return {
    identifier: request.identifier,
    at: trigger.date.getTime(),
    title: String(request.content.title ?? ''),
    body: String(request.content.body ?? ''),
    channel: trigger.channelId,
    request,
  };
}

function prayerRequestFor(item: PlannedPrayerAlert, ready: Gender | null) {
  const name = tr(`prayer.${item.prayer}` as Key);
  const { sound, channelId } = ring('adhan', ready);
  return {
    identifier: item.identifier,
    content: {
      title: tr('prayer.alertTitle', { name }),
      body: tr('prayer.alertBody', { name }),
      sound,
      data: { url: '/prayer' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: item.at,
      ...(channelId ? { channelId } : {}),
    },
  } as const;
}

function requestFor(item: PlannedReminder, ready: Gender | null) {
  const { title, body } = contentFor(item);
  // Revision says «تعاهدوا القرآن»; a routine says its own name.
  const { sound, channelId } = ring(kindOfSubject(item.subject), ready);
  return {
    identifier: item.identifier,
    content: {
      // Through the catalogue, not hardcoded: this app speaks three languages,
      // and a notification is the one piece of it that appears when the app is
      // closed.
      title,
      body,
      // Named on the notification as well as the channel. Below Android 8 the
      // channel does not exist and this is the only thing that carries the
      // sound; from 8 up the channel wins and this is inert. The SDK 57 docs
      // ask for both for exactly that reason.
      sound,
      // Where a tap goes — see `urlForSubject`.
      data: { url: urlForSubject(item.subject) },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: item.at,
      ...(channelId ? { channelId } : {}),
    },
  } as const;
}

/**
 * The adhan alerts actually queued on the phone, soonest first.
 *
 * Read back from Android rather than from the plan, so Settings → Reminders
 * can show what will really ring. "The adhan notification is not coming" was
 * reported on 2026-10-10 with no way to tell, on the phone, whether the switch
 * was off, the location unset, or the alarms refused — this line answers that.
 */
export async function scheduledAdhans(): Promise<{ prayer: string; at: Date }[]> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const out: { prayer: string; at: Date }[] = [];
  for (const n of scheduled) {
    if (!n.identifier.startsWith(PRAYER_ALERT_PREFIX)) continue;
    // Android hands a date trigger back as `{ type: 'date', value: <ms> }`.
    const value = (n.trigger as { value?: unknown } | null)?.value;
    if (typeof value !== 'number') continue;
    const prayer = n.identifier.slice(PRAYER_ALERT_PREFIX.length).split('@')[0];
    out.push({ prayer, at: new Date(value) });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Cancels every reminder this app has scheduled, of either kind. */
export async function cancelAllReminders(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => isReminderIdentifier(n.identifier))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})),
  );
}

/**
 * Fires the reminder sound now, so it can be heard before it is relied on.
 *
 * A reminder is chosen in the afternoon and heard for the first time at half
 * five the next morning, which is a bad moment to discover it is not the sound
 * you wanted.
 *
 * Scheduled two seconds out rather than presented immediately, and on the same
 * channel as a real one, so what is heard is what will be heard — the channel is
 * where the sound actually lives on Android, and a notification presented
 * outside it would be a demonstration of something else.
 */
export async function playReminderSound(kind: ChannelKind = 'quran'): Promise<boolean> {
  if (!(await ensurePermission())) return false;
  const ready = await ensureChannels();
  const { sound, channelId } = ring(kind, ready);
  if (alarmsAvailable) {
    await testAlarm({
      id: 'card:test',
      at: Date.now(),
      kind: 'card',
      title: tr(CHANNEL_TEXT[kind].name),
      body: tr('reminder.testBody'),
      channel: channelId ?? '',
      url: '/settings/reminder',
      words: { open: tr('card.open'), close: tr('card.close') },
    });
    return true;
  }
  await Notifications.scheduleNotificationAsync({
    content: {
      title: tr(CHANNEL_TEXT[kind].name),
      body: tr('reminder.testBody'),
      sound,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 2,
      ...(channelId ? { channelId } : {}),
    },
  });
  return true;
}

/**
 * Whether an app-wide reminder from the old scheme is still queued.
 *
 * Read once, on the first launch after the upgrade, to answer a question the
 * database cannot: *was this switched on?* The switch used to have no row —
 * a repeating alarm was its own record of being on — so without this an install
 * that had one would come up from the upgrade with it silently off, and the
 * user would find out by not being reminded. See `syncRemindersFromDb`.
 */
export async function hasLegacyAppReminder(): Promise<boolean> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  return scheduled.some((n) => n.identifier.startsWith(APP_REMINDER_PREFIX));
}

/*
 * There is deliberately no `isReminderScheduled` here any more.
 *
 * The settings switch used to read its own state off the notification queue,
 * which was sound while a reminder was a repeating alarm that sat there forever.
 * A queue the app refills cannot answer it: empty means *off* or *nothing due*,
 * and on a day already read the correct queue for a switched-on reminder is
 * empty. The switch is a row in `settings` now — see `SETTING_REMINDER_ON`.
 */

export type { ReminderSource, ReminderSubject };
