import { useFonts } from 'expo-font';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { Text } from '@/ui/AppText';
import { runAutoBackup } from '@/db/autoBackup';
import { runFolderBackup } from '@/db/folderBackup';
import { startDueRounds } from '@/db/categories';
import { syncRemindersFromDb } from '@/db/reminders';
import {
  SETTING_GENDER,
  SETTING_LANGUAGE,
  SETTING_STRENGTH_BACKFILLED,
  SETTING_READER_DARK, SETTING_THEME,
} from '@/db/seed';
import { backfillPageState } from '@/db/schedule';
import { prayerConfigFrom } from '@/db/prayer';
import { getAllSettings, putSetting, SettingsFeed, useSettings } from '@/db/settings';
import { BootProvider, useDatabase } from '@/db/useDatabase';
import { featuresFromSettings, useFeaturePrefs } from '@/state/featurePrefs';
import { msUntilNextDay, refreshToday, setFajrPlace, today, useDevClock } from '@/state/devClock';
import { hydrateLang } from '@/state/langPrefs';
import { hydrateGender } from '@/state/genderPrefs';
import { hydrateReaderDark, hydrateTheme } from '@/state/themePrefs';
import { FONT_ASSETS, font, space, useTheme, SectionContext } from '@/theme';

import { Intro } from './Intro';
import { NotificationTaps } from './NotificationTaps';

/**
 * Holds the app back until migrations, seeding and the onboarding lookup finish.
 * A failure here means the database is unusable, so it's shown plainly rather
 * than swallowed.
 *
 * The wait is the title card rather than a spinner. It costs nothing — the work
 * was happening anyway — and this component mounts once per process, so the card
 * is a cold-start thing and never appears on a tab switch or a return from the
 * background.
 */
/** How long after the app first draws before its housekeeping starts. */
const HOUSEKEEPING_DELAY_MS = 1500;

export function Boot({ children }: { children: ReactNode }) {
  const t = useTheme();
  const { ready, error, onboarded, setOnboarded } = useDatabase();
  /** Set by the card itself, at whichever comes last: its own end, or a tap. */
  const [introDone, setIntroDone] = useState(false);
  const finishIntro = useCallback(() => setIntroDone(true), []);
  /** Theme, language and the extras are in; what follows may read them. */
  const [hydrated, setHydrated] = useState(false);
  // Waiting for the Arabic face too, so the first frame is never a fallback
  // that then reflows. `fontError` is not fatal: the system Arabic face is a
  // worse mushaf but a perfectly usable app, and refusing to start over a
  // typeface would be the wrong trade.
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);

  /**
   * Everything the app needs out of the settings table, from **one** read, in
   * the order the rest of boot depends on.
   *
   * It used to be two effects and three reads, and the order between them was
   * whatever the promises happened to settle in. That was survivable while the
   * only readers were the theme and the language — the worst case was a frame of
   * the wrong colour. It stopped being survivable when the reminder queue
   * learned to mention how many pages have gone quiet: that asks the feature
   * store whether the strength extra is on, and a queue built before the
   * switches had hydrated would bake a fortnight of notifications against the
   * *defaults* rather than against the user's answers. A notification's words
   * are fixed when it is scheduled, so that mistake outlives the launch.
   *
   * Hence one chain, and the sequence is load-bearing:
   *
   *  1. **Theme, language and the extras** — everything drawn or written below
   *     reads one of the three. Until this lands the app follows the phone,
   *     which is one frame on a cold start.
   *  2. (Below, once the app is on screen.) **The reminder queue**, rebuilt from the database. It needs the language
   *     (a notification's words are fixed when it is queued) and now the extras
   *     too. A daily trigger survives a reboot on its own, but a restored
   *     backup, a reinstall or a rename would otherwise leave the schedule
   *     saying something the database no longer does.
   *  3. **The housekeeping** — the day's automatic copy and the one-time rebuild
   *     of the strength cache. Neither is awaited by anything on screen, and
   *     since 2026-10-16 neither starts until the screen has been up a moment.
   */
  useEffect(() => {
    if (!ready) return;
    void (async () => {
      const settings = await getAllSettings();
      hydrateTheme(settings.get(SETTING_THEME));
      hydrateReaderDark(settings.get(SETTING_READER_DARK));
      hydrateLang(settings.get(SETTING_LANGUAGE));
      // Before the reminders: a channel's voice is chosen by it.
      hydrateGender(settings.get(SETTING_GENDER));
      const features = featuresFromSettings(settings);
      useFeaturePrefs.getState().hydrate(features);
      // Before anything is written: the day begins at Fajr where a place is set.
      setFajrPlace(prayerConfigFrom((k) => settings.get(k)));
      setHydrated(true);
    })();
  }, [ready]);

  /**
   * The housekeeping, once the app is on screen and has had a moment.
   *
   * It used to start the instant the database was ready — which is the same
   * instant Today mounts and runs its own queries and animations — so the
   * reminder reconcile, the day's backup and the strength rebuild all competed
   * with the first screen for the one JS thread. Reported as the app "hanging
   * a little" on its opening page, 2026-10-16. None of it is waited on by
   * anything drawn, so it waits for the screen instead.
   */
  useEffect(() => {
    if (!hydrated || !introDone) return;
    const timer = setTimeout(() => void housekeeping(), HOUSEKEEPING_DELAY_MS);
    return () => clearTimeout(timer);

    async function housekeeping() {
      const settings = await getAllSettings();

      // A Friday-only category starts its range again on Friday — before the
      // reminders are rebuilt, so they ask for the new round, not the old one.
      await startDueRounds().catch(() => undefined);
      await syncRemindersFromDb();

      void runAutoBackup(today()).then(() => runFolderBackup(today()));

      /*
       * The one-time rebuild of the strength cache.
       *
       * `page_state` was never written by the three functions through which
       * every page a real user has ever read arrives — see `advancePageState`.
       * That is fixed going forward, which leaves every existing install with an
       * empty table behind months of reading.
       *
       * The flag is written only on the way out, so a launch killed half-way
       * tries again rather than recording a rebuild that did not finish. A
       * failure is swallowed: this is a cache, and an install that cannot
       * rebuild it still opens and still records everything — it would show the
       * grey wall it showed before this existed.
       */
      if (!settings.has(SETTING_STRENGTH_BACKFILLED)) {
        try {
          await backfillPageState(false);
          await putSetting(SETTING_STRENGTH_BACKFILLED, today());
        } catch {
          // Left unflagged, so the next launch has another go.
        }
      }
    }
  }, [hydrated, introDone]);

  /**
   * And again on every return from the background.
   *
   * Reminders are a queue of one-shot alarms now rather than a repeat that runs
   * itself (see `src/lib/reminderPlan.ts`), so something has to refill it. This
   * is that something: the queue is deep enough that a launch a fortnight from
   * now would still be in time, and an app coming to the foreground is the
   * cheapest, most frequent moment there is to top it up.
   *
   * It also catches the day turning over while the app sat in memory overnight —
   * today's slot has moved on, and yesterday's "already read" no longer excuses
   * it.
   */
  useEffect(() => {
    if (!ready) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      // Before anything reads the day: screens kept in memory overnight still
      // hold yesterday until told otherwise. See `refreshToday`.
      refreshToday();
      void startDueRounds()
        .catch(() => undefined)
        .then(() => syncRemindersFromDb());
      // A phone that keeps the app in memory for days never cold-starts, and
      // the snapshot used to be taken only on a cold start. Cheap when today's
      // file already exists — it returns before building anything.
      void runAutoBackup(today()).then(() => runFolderBackup(today()));
    });
    return () => sub.remove();
  }, [ready]);

  /**
   * And at Fajr (midnight with no place set), for the app that is open on
   * screen as the day turns. Timers do not run while the app is in the
   * background, which is what the listener above is for. Re-armed when the
   * place moves, since that moves Fajr.
   */
  const fajrPlace = useDevClock((s) => s.fajrPlace);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      timer = setTimeout(() => {
        refreshToday();
        // The day a weekday category is read on has just begun.
        void startDueRounds().catch(() => undefined);
        arm();
      }, msUntilNextDay());
    };
    arm();
    return () => clearTimeout(timer);
  }, [fajrPlace]);

  if (error) {
    return (
      <View style={[styles.center, { backgroundColor: t.bg }]}>
        <Text style={[styles.title, { color: t.ember }]}>Database error</Text>
        <Text style={[styles.body, { color: t.textDim }]}>{error.message}</Text>
      </View>
    );
  }

  // Both conditions, deliberately. The card is a floor on how *soon* the app can
  // appear, never a ceiling on how long boot may take — so a slow migration
  // holds it over rather than cutting it off half-drawn.
  if (!introDone || !ready || !(fontsLoaded || fontError)) {
    /**
     * `textReady` is what lets the title card speak the user's language.
     *
     * The card's words cannot be drawn on its first frame: the saved language
     * is still coming out of SQLite and Amiri and the nastaliq face are still
     * being read off disk. Drawing them anyway would paint English in a
     * fallback face and then swap both under the reader — so the card animates
     * its mark, which has no language, and holds the words until this is true.
     *
     * `ready` covers the language because `hydrateLang` is chained off the same
     * database that sets it; `fontError` counts as ready because a missing
     * typeface is a worse-looking app, not a reason to sit on a black screen.
     */
    // The Qur'an's own colour for the title card: gold on the emerald night.
    return (
      <SectionContext.Provider value="read">
        <Intro onDone={finishIntro} textReady={ready && Boolean(fontsLoaded || fontError)} />
      </SectionContext.Provider>
    );
  }

  return (
    <BootProvider value={{ onboarded, setOnboarded }}>
      <SettingsFeed />
      <FajrPlaceFeed />
      {children}
      <NotificationTaps />
    </BootProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
    gap: space.sm,
  },
  title: { fontSize: font.lg, fontWeight: '700' },
  body: { fontSize: font.sm, textAlign: 'center' },
});

/**
 * Keeps the day's Fajr in step with the prayer place, so choosing a city or a
 * method moves the day's turn with it. Renders nothing.
 */
function FajrPlaceFeed() {
  const settings = useSettings();
  const config = prayerConfigFrom((k) => settings.get(k));
  // An empty map is the feed before its first read, not a place cleared.
  const loaded = settings.size > 0;
  useEffect(() => {
    if (loaded) setFajrPlace(config);
  }, [config, loaded]);
  return null;
}
