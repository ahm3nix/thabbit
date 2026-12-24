import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import * as ScreenOrientation from 'expo-screen-orientation';

import { type PageMode } from '@/state/readerPrefs';

/**
 * Android's `SCREEN_ORIENTATION_USER` — "the user's current preferred
 * orientation". Auto-rotate on, it follows the phone; auto-rotate off, it snaps
 * to the rotation the user has locked.
 *
 * Deliberately *not* `OrientationLock.DEFAULT`, which maps to
 * `SCREEN_ORIENTATION_UNSPECIFIED` — "no preference, system decides". That is
 * the bug this constant exists to fix: coming out of Locked with Android
 * auto-rotate switched off, "no preference" let Android keep the landscape it
 * had already been forced into, and the reader was stranded sideways with no way
 * back. `USER` asserts the preference instead of declining to have one, so
 * Android re-evaluates and returns to the user's locked rotation.
 *
 * There is no `OrientationLock` member for it, hence `lockPlatformAsync`.
 * Verified against the installed native module: `enums/OrientationAttr.kt` maps
 * `User(SCREEN_ORIENTATION_USER)`, and the JS wrapper forwards the raw int.
 */
const ANDROID_SCREEN_ORIENTATION_USER = 2;

/**
 * Decides who owns the screen rotation while the mushaf is open.
 *
 * Reading is the only reason to hold this phone sideways, so landscape is a
 * property of *this screen*, not of the app. Android has one orientation
 * setting per Activity and this is a single-Activity app, so the manifest pins
 * the whole thing to `portrait` and the reader lifts that at runtime.
 *
 * **The phone's own rotation switch is the boss.** Only `locked` overrides it,
 * and only because being frozen sideways is the entire point of that mode and
 * the user turns it on deliberately. With Android auto-rotate off you get two
 * pages upright and narrow, and nothing in the app argues with that.
 */
export function useReaderOrientation(mode: PageMode) {
  const focused = useIsFocused();

  // No cleanup function on purpose. Changing mode while reading must re-lock
  // straight from one policy to the next; a cleanup would drop through portrait
  // first and flick the screen round on the way.
  useEffect(() => {
    if (!focused) {
      // Leaving for another tab has to right the app even though the reader
      // stays mounted, and even though the phone is still physically sideways.
      void lockPortrait();
      return;
    }
    void applyReaderOrientation(mode);
  }, [focused, mode]);

  useEffect(() => () => void lockPortrait(), []);
}

/** True when this mode freezes the screen sideways rather than following the phone. */
export function freezesLandscape(mode: PageMode): boolean {
  return mode === 'locked';
}

async function applyReaderOrientation(mode: PageMode) {
  try {
    if (freezesLandscape(mode)) {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
      return;
    }
    await ScreenOrientation.lockPlatformAsync({
      screenOrientationConstantAndroid: ANDROID_SCREEN_ORIENTATION_USER,
    });
  } catch {
    // Orientation is a nicety; failing to set it is not worth an error screen.
  }
}

async function lockPortrait() {
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  } catch {
    // As above.
  }
}
