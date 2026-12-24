import { SPOKEN_REMINDERS } from '@/mushaf/edition';

import { channelFor, channelsFor, kindOfSubject, staleChannelIds } from '../reminderChannels';

/** The voices ship only in the personal build; the public one rings a chime. */
const voiced = SPOKEN_REMINDERS ? it : it.skip;
const chimed = SPOKEN_REMINDERS ? it.skip : it;

describe('reminder channels', () => {
  voiced('rings revision, each routine and the adhan on channels of their own', () => {
    const ids = channelsFor('woman').map((c) => c.id);
    expect(new Set(ids).size).toBe(5);
    expect(channelFor('quran', 'woman').sound).toBe('quran_woman.wav');
    expect(channelFor('adhan', 'woman')).toEqual(channelFor('adhan', 'man'));
  });

  voiced('gives each voice its own channels and deletes the other voice’s', () => {
    expect(channelFor('morning', 'man').id).not.toBe(channelFor('morning', 'woman').id);
    const stale = staleChannelIds('man');
    expect(stale).toContain(channelFor('morning', 'woman').id);
    expect(stale).toContain('taahud-reminders-v3');
    for (const c of channelsFor('man')) expect(stale).not.toContain(c.id);
  });

  it('says the routine’s name for a routine, the hadith for everything else', () => {
    expect(kindOfSubject({ kind: 'dua', routine: 'evening', done: 0, total: 5 })).toBe('evening');
    expect(kindOfSubject({ kind: 'app' })).toBe('quran');
    expect(kindOfSubject({ kind: 'category', id: 1, name: 'Sabaq', dailyGoal: 2 })).toBe('quran');
  });

  voiced('has every sound it names bundled through app.json', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const app = require('../../../app.json') as { expo: { plugins: unknown[] } };
    const plugin = app.expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-notifications') as [string, { sounds: string[] }];
    const sounds = plugin[1].sounds.map((s: string) => s.split('/').pop() ?? '');
    for (const g of ['man', 'woman'] as const) {
      for (const c of channelsFor(g)) expect(sounds).toContain(c.sound);
    }
  });

  chimed('rings every reminder with the chime and prayer times with the adhan, whatever the voice', () => {
    const ids = channelsFor('woman').map((c) => c.id);
    expect(new Set(ids).size).toBe(5);
    expect(channelsFor('woman')).toEqual(channelsFor('man'));
    for (const c of channelsFor('man')) {
      expect(c.sound).toBe(c.kind === 'adhan' ? 'adhan.wav' : 'taahud_chime.wav');
    }
    for (const c of channelsFor('man')) expect(staleChannelIds('man')).not.toContain(c.id);
  });

  chimed('has the chime bundled, by the alarm module', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as { existsSync(path: string): boolean };
    expect(fs.existsSync('modules/taahud-alarm/android/src/main/res/raw/taahud_chime.wav')).toBe(true);
  });
});
