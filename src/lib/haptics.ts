import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * On Android the docs steer away from the Vibrator-backed paths toward
 * `performAndroidHapticsAsync`, which mirrors iOS and needs no VIBRATE
 * permission. Failures are swallowed: a device without a haptic motor must not
 * turn a successful log into an error.
 */
async function fire(android: Haptics.AndroidHaptics, ios: () => Promise<void>) {
  try {
    if (Platform.OS === 'android') await Haptics.performAndroidHapticsAsync(android);
    else await ios();
  } catch {
    // No haptic engine, or the user disabled them. Nothing to recover from.
  }
}

/** A review was saved. */
export function hapticSaved() {
  return fire(Haptics.AndroidHaptics.Confirm, () =>
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  );
}

/** Something couldn't be saved. */
export function hapticRejected() {
  return fire(Haptics.AndroidHaptics.Reject, () =>
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  );
}

/** A chip, rating or toggle changed. */
export function hapticSelect() {
  return fire(Haptics.AndroidHaptics.Virtual_Key, () => Haptics.selectionAsync());
}
