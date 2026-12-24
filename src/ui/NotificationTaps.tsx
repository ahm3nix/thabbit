import * as Notifications from 'expo-notifications';
import { router, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { takeCardOpen } from '../../modules/taahud-alarm';

import { useOnboarded } from '@/db/useDatabase';
import { urlFromNotification } from '@/lib/notificationUrl';

/**
 * Opens the screen a tapped reminder is about — the category's place in the
 * mushaf, the adhkar, the prayer times, Surah al-Kahf. See `urlForSubject`.
 *
 * Follows the SDK 57 docs' Expo Router pattern: the response that launched the
 * app is read once, and a listener catches taps while it runs. Two additions:
 * it waits for the root navigator to exist, since a push into a stack that has
 * not mounted is lost, and it clears the launch response once followed, so a
 * remount cannot send the user back there a second time.
 *
 * Before onboarding it does nothing: every screen is behind that question.
 *
 * Renders nothing; mounted by `Boot` beside the navigator.
 */
export function NotificationTaps() {
  const nav = useRootNavigationState();
  const onboarded = useOnboarded();
  const ready = Boolean(nav?.key) && onboarded;
  const launchHandled = useRef(false);

  useEffect(() => {
    if (!ready) return;
    const go = (n: Notifications.Notification) => {
      const url = urlFromNotification(n.request.content.data);
      if (url) router.push(url as never);
    };
    if (!launchHandled.current) {
      launchHandled.current = true;
      const last = Notifications.getLastNotificationResponse();
      if (last?.notification) {
        go(last.notification);
        Notifications.clearLastNotificationResponse();
      }
    }
    const sub = Notifications.addNotificationResponseReceivedListener((r) => go(r.notification));
    // A card leaves its screen here for the app to collect, at launch and on every return.
    const collect = () => {
      void takeCardOpen().then((url) => {
        const to = url ? urlFromNotification({ url }) : null;
        if (to) router.push(to as never);
      });
    };
    collect();
    const state = AppState.addEventListener('change', (s) => {
      if (s === 'active') collect();
    });
    return () => {
      sub.remove();
      state.remove();
    };
  }, [ready]);

  return null;
}
