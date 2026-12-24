import { SPOKEN_REMINDERS } from '@/mushaf/edition';
import type { Gender } from '@/state/genderPrefs';

import type { ReminderSubject } from './reminderPlan';

/**
 * Which Android channel — and so which sound — each kind of notification rings
 * on.
 *
 * Until 2026-10-09 there was one channel, "Revision reminders", and one sound:
 * a voice saying «تعاهدوا القرآن» for every notification, the Adhan and the
 * morning ruqyah included. He found that confusing, and he was right — a call
 * to keep up the Qur'an announcing Dhuhr says the wrong thing. So each kind has
 * its own channel, named for what it is, and its own sound:
 *
 *  - **quran**: revision of the categories, and the app-wide reminder. The voice
 *    says «تَعَاهَدُوا القُرْآنَ», where it fits.
 *  - **morning / evening / sleep**: the routines, each saying its own name.
 *  - **adhan**: a recorded adhan (`scripts/build-adhan.py`).
 *
 * The spoken ones come in a man's and a woman's voice, chosen by the answer to
 * the first question the app asks (`src/state/genderPrefs.ts`). **Android 8+
 * fixes a channel's sound when the channel is created**, so the voice cannot be
 * switched on an existing channel; each voice has channels of its own, and the
 * other voice's channels are deleted, so the system settings list only the ones
 * in use. The `v1` is there for the same reason as before: changing a sound
 * means a new id.
 */
export type ChannelKind = 'quran' | 'morning' | 'evening' | 'sleep' | 'adhan';

export const SPOKEN_KINDS = ['quran', 'morning', 'evening', 'sleep'] as const;

export type ChannelSpec = {
  id: string;
  kind: ChannelKind;
  /** The file in `res/raw`, by name — see `app.json`'s `sounds`. */
  sound: string;
};

export function channelFor(kind: ChannelKind, gender: Gender): ChannelSpec {
  if (kind === 'adhan') return { id: 'taahud-adhan-v1', kind, sound: 'adhan.wav' };
  // The public build has no voices (see SPOKEN_REMINDERS): every reminder
  // rings the app's own chime, so the voice question does not split channels.
  if (!SPOKEN_REMINDERS) return { id: `taahud-${kind}-chime-v1`, kind, sound: 'taahud_chime.wav' };
  return { id: `taahud-${kind}-${gender}-v1`, kind, sound: `${kind}_${gender}.wav` };
}

/** Every channel this voice uses. */
export function channelsFor(gender: Gender): ChannelSpec[] {
  return [...SPOKEN_KINDS.map((k) => channelFor(k, gender)), channelFor('adhan', gender)];
}

/**
 * Ids this app coined that are no longer in use: the one mixed channel and its
 * past versions, and the other voice's channels. `default` is expo's own and
 * not ours to delete.
 */
export function staleChannelIds(gender: Gender): string[] {
  const other: Gender = gender === 'man' ? 'woman' : 'man';
  return [
    'taahud-reminders',
    'taahud-reminders-v1',
    'taahud-reminders-v2',
    'taahud-reminders-v3',
    ...(SPOKEN_REMINDERS ? SPOKEN_KINDS.map((k) => channelFor(k, other).id) : []),
  ];
}

/** What a planned reminder is, as a channel kind. */
export function kindOfSubject(subject: ReminderSubject): ChannelKind {
  return subject.kind === 'dua' ? subject.routine : 'quran';
}
